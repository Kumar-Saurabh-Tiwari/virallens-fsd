import { once } from "node:events";
import { Router, type NextFunction, type Request, type Response } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { logger } from "../logger.js";
import { ChatMessage } from "../models/chatMessage.js";
import { ChatSession } from "../models/chatSession.js";
import { Document } from "../models/document.js";
import { requireAuth } from "./auth.js";
import {
  hasConfiguredEmbeddingProvider,
  hasConfiguredLlm,
} from "../services/ingestion/ai.js";
import type {
  ActiveDocumentOverview,
  ConversationEntry,
} from "../services/rag/queryPlanning.js";
import { retrieveChunks } from "../services/rag/retrieval.js";
import { streamGroundedAnswer } from "../services/rag/streaming.js";
import type { FusedChunk } from "../services/rag/types.js";

const router = Router();
const abstentionMessage =
  "I couldn’t find sufficiently relevant evidence in your active documents to answer that. Try a more specific question or select another document.";

const messageSchema = z
  .object({
    message: z.string().trim().min(1).max(10_000),
    documentIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(100).optional(),
  })
  .strict();
const sessionSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

interface StreamCitation {
  number: number;
  chunkId: string;
  documentId: string;
  filename: string;
  versionNumber: number;
  pageNumber: number;
  contentType: FusedChunk["contentType"];
  quote: string;
}

router.post("/sessions", requireAuth, async (request, response) => {
  const userId = request.userId;
  if (userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  const parsedBody = sessionSchema.safeParse(request.body);
  if (!parsedBody.success) {
    response.status(400).json({ error: "Invalid chat session.", issues: parsedBody.error.issues });
    return;
  }

  const session = await ChatSession.create({
    userId,
    title: parsedBody.data.title ?? "New chat",
  });
  response.status(201).json({
    session: {
      id: session._id.toHexString(),
      title: session.title,
      createdAt: session.createdAt,
    },
  });
});

router.post("/sessions/:sessionId/messages", requireAuth, async (request, response, next) => {
  const userId = request.userId;
  const sessionId = parseObjectId(request.params.sessionId);
  if (userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  if (sessionId === undefined) {
    response.status(400).json({ error: "Invalid chat session ID." });
    return;
  }

  const body: unknown = request.body;
  const parsedBody = messageSchema.safeParse(body);
  if (!parsedBody.success) {
    response.status(400).json({ error: "Invalid chat message.", issues: parsedBody.error.issues });
    return;
  }
  if (!hasConfiguredLlm() || !hasConfiguredEmbeddingProvider()) {
    response.status(503).json({
      error:
        "Configure GROQ_API_KEY (or LLM_API_KEY) and an embedding provider before using chat. Ollama is the default embedding provider.",
    });
    return;
  }

  const chatSession = await ChatSession.findOne({ _id: sessionId, userId }).select("_id");
  if (chatSession === null) {
    response.status(404).json({ error: "Chat session not found." });
    return;
  }

  const documentIds = parsedBody.data.documentIds?.map((id) => new Types.ObjectId(id));
  const [recentMessages, scopedDocuments] = await Promise.all([
    ChatMessage.find({ sessionId, userId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(10)
      .select("role content citations")
      .lean()
      .exec(),
    Document.find({
      userId,
      isActiveVersion: true,
      ...(documentIds === undefined ? {} : { _id: { $in: documentIds } }),
    })
      .sort({ createdAt: -1 })
      .select("_id originalFilename versionNumber brief.tldr brief.documentType brief.keyMetrics brief.keyEntities")
      .lean()
      .exec(),
  ]);
  const conversationHistory: ConversationEntry[] = recentMessages
    .reverse()
    .map((message) => ({ role: message.role, content: message.content }));
  const activeDocuments: ActiveDocumentOverview[] = scopedDocuments.map((document) => ({
    documentId: document._id.toHexString(),
    filename: document.originalFilename,
    versionNumber: document.versionNumber,
    brief: document.brief === undefined
      ? null
      : {
          tldr: document.brief.tldr,
          documentType: document.brief.documentType,
          keyMetrics: document.brief.keyMetrics.map(({ label, value }) => ({ label, value })),
          keyEntities: [...document.brief.keyEntities],
        },
  }));
  const previousAssistantMessage = [...recentMessages].reverse().find((message) => message.role === "assistant");
  const carriedForwardChunkIds = [
    ...new Map(
      (previousAssistantMessage?.citations ?? []).map((citation) => [
        citation.chunkId.toHexString(),
        citation.chunkId,
      ]),
    ).values(),
  ];

  await ChatMessage.create({
    sessionId,
    userId,
    role: "user",
    content: parsedBody.data.message,
    citations: [],
    retrievalTrace: null,
    abstained: false,
  });
  await ChatSession.updateOne({ _id: sessionId, userId }, { $set: { updatedAt: new Date() } });

  const retrieval = await retrieveChunks({
    userId,
    query: parsedBody.data.message,
    ...(documentIds === undefined ? {} : { documentIds }),
    conversationHistory,
    activeDocuments,
    carriedForwardChunkIds,
  });
  let citations = retrieval.abstained ? [] : toCitations(retrieval.chunks);
  let abstained = retrieval.abstained;
  const controller = new AbortController();
  const onClose = (): void => {
    if (!response.writableEnded) {
      controller.abort();
    }
  };

  response.once("close", onClose);
  response.status(200);
  response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  response.setHeader("Cache-Control", "no-cache, no-transform");
  response.setHeader("Connection", "keep-alive");
  response.setHeader("X-Accel-Buffering", "no");
  response.flushHeaders();

  try {
    await sendSse(response, "retrieval", {
      citations,
      trace: retrieval.trace,
      abstained: retrieval.abstained,
    }, controller.signal);

    let answer: string;
    if (retrieval.abstained) {
      answer = abstentionMessage;
      await sendSse(response, "token", { token: answer }, controller.signal);
    } else {
      const generated = await streamGroundedAnswer(
        parsedBody.data.message,
        retrieval.chunks,
        async (token) => sendSse(response, "token", { token }, controller.signal),
        controller.signal,
        { conversationHistory, activeDocuments },
      );
      if (generated.abstained) {
        answer = abstentionMessage;
        citations = [];
        abstained = true;
        retrieval.trace.confidence.abstained = true;
        await sendSse(response, "retrieval", {
          citations,
          trace: retrieval.trace,
          abstained,
        }, controller.signal);
        await sendSse(response, "token", { token: answer }, controller.signal);
      } else {
        answer = generated.answer;
      }
    }

    const [assistantMessage] = await ChatMessage.create([
      {
        sessionId,
        userId,
        role: "assistant",
        content: answer,
        citations: citations.map((citation) => ({
          chunkId: new Types.ObjectId(citation.chunkId),
          documentId: new Types.ObjectId(citation.documentId),
          filename: citation.filename,
          pageNumber: citation.pageNumber,
          quote: citation.quote,
        })),
        retrievalTrace: retrieval.trace,
        abstained,
      },
    ]);
    if (assistantMessage === undefined) {
      throw new Error("Assistant response was not persisted.");
    }
    await ChatSession.updateOne({ _id: sessionId, userId }, { $set: { updatedAt: new Date() } });
    await sendSse(response, "done", {
      messageId: assistantMessage._id.toHexString(),
      content: answer,
      citations,
      abstained,
    }, controller.signal);
    response.end();
  } catch (error: unknown) {
    logger.error(
      { err: error, sessionId: sessionId.toHexString(), userId: userId.toHexString() },
      "Chat response stream failed",
    );
    if (!response.destroyed && !controller.signal.aborted) {
      try {
        await sendSse(response, "error", { error: "The answer stream could not be completed." }, controller.signal);
        response.end();
      } catch {
        response.destroy();
      }
    }
  } finally {
    response.off("close", onClose);
  }
});

router.use((error: unknown, _request: Request, response: Response, next: NextFunction) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  logger.error({ err: error }, "Chat route failed");
  response.status(500).json({ error: "An unexpected chat error occurred." });
});

async function sendSse(
  response: Response,
  event: "retrieval" | "token" | "done" | "error",
  data: unknown,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted || response.destroyed) {
    throw new Error("The client closed the chat stream.");
  }
  const accepted = response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  if (!accepted) {
    await once(response, "drain", { signal });
  }
}

function toCitations(chunks: readonly FusedChunk[]): StreamCitation[] {
  return chunks.map((chunk, index) => ({
    number: index + 1,
    chunkId: chunk._id.toHexString(),
    documentId: chunk.documentId.toHexString(),
    filename: chunk.filename,
    versionNumber: chunk.versionNumber,
    pageNumber: chunk.pageNumber,
    contentType: chunk.contentType,
    quote: chunk.content,
  }));
}

function parseObjectId(value: string | string[] | undefined): Types.ObjectId | undefined {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
    return undefined;
  }
  return new Types.ObjectId(value);
}

export default router;
