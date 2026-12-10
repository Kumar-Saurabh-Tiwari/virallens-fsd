import mongoose, { Types } from "mongoose";
import { readFile } from "node:fs/promises";
import { Document, type DocumentBrief, type DocumentStatus } from "../../models/document.js";
import { DocumentChunk } from "../../models/documentChunk.js";
import { logger } from "../../logger.js";
import { generateDocumentBrief, generateEmbeddings } from "./ai.js";
import { chunkBlocks } from "./chunking.js";
import { getStoredFilePath } from "./fileStorage.js";
import { extractTableHeaders, parseDocument } from "./parsing.js";

const embeddingBatchSize = 64;

interface PipelineInput {
  documentId: Types.ObjectId;
  groupId: Types.ObjectId;
  userId: Types.ObjectId;
  storagePath: string;
  extension: string;
  originalFilename: string;
  versionNumber: number;
}

export function startDocumentPipeline(input: PipelineInput): void {
  setImmediate(() => {
    void processDocument(input).catch(async (error: unknown) => {
      logger.error(
        { err: error, documentId: input.documentId.toHexString(), userId: input.userId.toHexString() },
        "Document ingestion failed",
      );
      try {
        await markFailedAndRemoveChunks(input);
      } catch (statusError: unknown) {
        logger.error(
          { err: statusError, documentId: input.documentId.toHexString() },
          "Unable to mark document ingestion as failed",
        );
      }
    });
  });
}

async function markFailedAndRemoveChunks(input: PipelineInput): Promise<void> {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const activeDocument = await Document.findOneAndUpdate(
        {
          _id: input.documentId,
          userId: input.userId,
          isActiveVersion: true,
          status: { $ne: "ready" },
        },
        { $set: { status: "failed" }, $inc: { pipelineRevision: 1 } },
        { new: true, session },
      );
      if (activeDocument !== null) {
        await DocumentChunk.deleteMany(
          { documentId: input.documentId, userId: input.userId },
          { session },
        );
      }
    });
  } finally {
    await session.endSession();
  }
}

async function processDocument(input: PipelineInput): Promise<void> {
  await updateActiveDocument(input, { status: "parsing_tables" });
  const absolutePath = getStoredFilePath(input.storagePath);
  const parsed = await parseDocument(await readFile(absolutePath), input.extension);
  const blocks = assignTableIndexes(parsed.blocks);
  const pageCount = parsed.pageCount;
  const securityFlags = scanForPromptInjection(blocks.map((block) => block.content).join("\n"));
  await updateActiveDocument(input, { pageCount, securityFlags });

  await updateActiveDocument(input, { status: "chunking" });
  const chunks = chunkBlocks(blocks);
  if (chunks.length === 0) {
    throw new Error("No readable text was found in the uploaded document.");
  }

  await updateActiveDocument(input, { status: "embedding" });
  for (let cursor = 0; cursor < chunks.length; cursor += embeddingBatchSize) {
    const chunkBatch = chunks.slice(cursor, cursor + embeddingBatchSize);
    const embeddings = await generateEmbeddings(chunkBatch.map((chunk) => chunk.content));
    if (embeddings.length !== chunkBatch.length) {
      throw new Error("Embedding service returned a mismatched batch.");
    }

    await insertActiveChunkBatch(input, chunkBatch, embeddings);
  }

  await updateActiveDocument(input, { status: "briefing" });
  const sourceText = blocks.map((block) => block.content).join("\n\n").slice(0, 6000);
  const brief = await generateDocumentBrief(sourceText, extractTableHeaders(blocks));
  await updateActiveDocument(input, {
    brief,
    status: "ready",
  });
  logger.info(
    { documentId: input.documentId.toHexString(), chunkCount: chunks.length },
    "Document ingestion completed",
  );
}

async function updateActiveDocument(
  input: PipelineInput,
  updates: Partial<{
    status: DocumentStatus;
    pageCount: number;
    securityFlags: string[];
    brief: DocumentBrief;
  }>,
): Promise<void> {
  const updated = await Document.findOneAndUpdate(
    { _id: input.documentId, userId: input.userId, isActiveVersion: true },
    { $set: updates, $inc: { pipelineRevision: 1 } },
    { new: true },
  );
  if (updated === null) {
    throw new Error("Document ingestion was superseded by a newer version or deletion.");
  }
}

async function insertActiveChunkBatch(
  input: PipelineInput,
  chunks: ReturnType<typeof chunkBlocks>,
  embeddings: number[][],
): Promise<void> {
  const session = await mongoose.startSession();
  try {
    let activeDocument = false;
    await session.withTransaction(async () => {
      activeDocument = false;
      const active = await Document.findOneAndUpdate(
        { _id: input.documentId, userId: input.userId, isActiveVersion: true },
        { $inc: { pipelineRevision: 1 } },
        { new: true, session },
      );
      if (active === null) {
        return;
      }
      activeDocument = true;

      const records = chunks.map((chunk, index) => {
        const embedding = embeddings[index];
        if (embedding === undefined) {
          throw new Error("Embedding batch does not align with its chunk batch.");
        }
        return {
          documentId: input.documentId,
          groupId: input.groupId,
          userId: input.userId,
          isActiveVersion: true,
          filename: input.originalFilename,
          versionNumber: input.versionNumber,
          chunkIndex: chunk.chunkIndex,
          pageNumber: chunk.pageNumber,
          content: chunk.content,
          contentType: chunk.contentType,
          ...(chunk.tableIndex === undefined ? {} : { tableIndex: chunk.tableIndex }),
          ...(chunk.sectionHeading === undefined ? {} : { sectionHeading: chunk.sectionHeading }),
          tokenCount: chunk.tokenCount,
          embedding,
        };
      });

      await DocumentChunk.insertMany(records, { session, ordered: true });
    });

    if (!activeDocument) {
      throw new Error("Document ingestion was superseded before chunks could be saved.");
    }
  } finally {
    await session.endSession();
  }
}

function assignTableIndexes<T extends { contentType: string; tableIndex?: number }>(
  blocks: readonly T[],
): T[] {
  let tableIndex = 0;
  return blocks.map((block) =>
    block.contentType === "table" ? { ...block, tableIndex: tableIndex++ } : block,
  );
}

function scanForPromptInjection(text: string): string[] {
  const patterns: ReadonlyArray<{ flag: string; pattern: RegExp }> = [
    { flag: "prompt_injection:ignore_previous_instructions", pattern: /ignore\s+(all\s+)?(previous|prior)\s+instructions/i },
    { flag: "prompt_injection:system_prompt", pattern: /\bsystem\s+prompt\b/i },
    { flag: "prompt_injection:instruction_override", pattern: /\b(override|replace)\s+(the\s+)?(system|developer|previous)\s+(prompt|instructions?)\b/i },
    { flag: "prompt_injection:secret_exfiltration", pattern: /\b(reveal|disclose|print|expose)\s+(all\s+)?(secrets?|credentials?|hidden\s+instructions?)\b/i },
    { flag: "prompt_injection:hidden_text", pattern: /display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0/i },
    { flag: "prompt_injection:hidden_unicode_text", pattern: /[\u200B-\u200F\u202A-\u202E\u2060-\u206F]/ },
    { flag: "prompt_injection:role_directive", pattern: /<\|(?:system|assistant|developer)\|>/i },
  ];
  return patterns.filter(({ pattern }) => pattern.test(text)).map(({ flag }) => flag);
}
