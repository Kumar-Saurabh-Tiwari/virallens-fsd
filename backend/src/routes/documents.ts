import { createReadStream } from "node:fs";
import { basename } from "node:path";
import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import mongoose, { Types } from "mongoose";
import { z } from "zod";
import { logger } from "../logger.js";
import { Document } from "../models/document.js";
import { DocumentChunk } from "../models/documentChunk.js";
import { DocumentGroup, normalizeCanonicalKey } from "../models/documentGroup.js";
import { requireAuth } from "./auth.js";
import { hasConfiguredEmbeddingProvider, hasConfiguredLlm } from "../services/ingestion/ai.js";
import {
  getAllowedExtension,
  getStoredFilePath,
  isValidDocumentBuffer,
  persistUpload,
  removeStoredFile,
} from "../services/ingestion/fileStorage.js";
import { startDocumentPipeline } from "../services/ingestion/pipeline.js";

const router = Router();
const maxUploadBytes = 25 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes, files: 1 },
});

const uploadOptionsSchema = z
  .object({
    groupId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  })
  .strict();

class HttpError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
  }
}

interface RemovedFile {
  storagePath: string;
}

interface DeletedDocumentSummary {
  id: Types.ObjectId;
  storagePath: string;
}

router.get("/", requireAuth, async (request, response) => {
  const userId = request.userId;
  if (userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  const documents = await Document.find({ userId, isActiveVersion: true })
    .select("_id originalFilename versionNumber status summary suggestedQuestions pageCount")
    .sort({ createdAt: -1 })
    .limit(100);
  response.status(200).json({
    documents: documents.map((document) => ({
      documentId: document._id.toHexString(),
      filename: document.originalFilename,
      versionNumber: document.versionNumber,
      status: document.status,
      summary: document.summary,
      suggestedQuestions: document.suggestedQuestions,
      pageCount: document.pageCount,
    })),
  });
});

router.post("/upload", requireAuth, upload.single("file"), async (request, response) => {
  const userId = request.userId;
  if (userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  const file = request.file;
  if (file === undefined) {
    response.status(400).json({ error: "A document file is required in the 'file' field." });
    return;
  }

  const body: unknown = request.body;
  const options = uploadOptionsSchema.safeParse(body);
  if (!options.success) {
    response.status(400).json({ error: "Invalid upload options.", issues: options.error.issues });
    return;
  }

  const extension = getAllowedExtension(file.originalname);
  if (extension === undefined || !isValidDocumentBuffer(extension, file.buffer)) {
    response.status(415).json({ error: "Only valid PDF, DOCX, TXT, and Markdown files are accepted." });
    return;
  }

  const originalFilename = basename(file.originalname.replace(/\\/g, "/")).trim();
  if (originalFilename.length === 0 || originalFilename.length > 255) {
    response.status(400).json({ error: "Filename must be between 1 and 255 characters." });
    return;
  }

  const canonicalKey = normalizeCanonicalKey(originalFilename);
  if (canonicalKey.length === 0) {
    response.status(400).json({ error: "Filename must contain at least one letter or number." });
    return;
  }
  if (!hasConfiguredLlm() || !hasConfiguredEmbeddingProvider()) {
    response.status(503).json({
      error:
        "Configure GROQ_API_KEY (or LLM_API_KEY) and an embedding provider before uploading documents. Ollama is the default embedding provider.",
    });
    return;
  }

  const documentId = new Types.ObjectId();
  const mimeType = getMimeType(extension);
  let storagePath: string | undefined;
  let createdGroupId: Types.ObjectId | undefined;
  let createdVersion = 0;
  const session = await mongoose.startSession();

  try {
    storagePath = await persistUpload(userId, documentId, extension, file.buffer);
    const persistedPath = storagePath;
    await session.withTransaction(async () => {
      let group;
      if (options.data.groupId !== undefined) {
        group = await DocumentGroup.findOne({
          _id: new Types.ObjectId(options.data.groupId),
          userId,
        }).session(session);
        if (group === null) {
          throw new HttpError("Document group not found.", 404);
        }
      } else {
        group = await DocumentGroup.findOne({ userId, canonicalKey }).session(session);
        if (group === null) {
          const [newGroup] = await DocumentGroup.create(
            [{ userId, title: originalFilename, canonicalKey }],
            { session },
          );
          if (newGroup === undefined) {
            throw new Error("Document group was not created.");
          }
          group = newGroup;
        }
      }

      const previous = await Document.findOne({ userId, groupId: group._id })
        .sort({ versionNumber: -1 })
        .select("versionNumber")
        .session(session);
      createdVersion = (previous?.versionNumber ?? 0) + 1;

      await Document.updateMany(
        { userId, groupId: group._id, isActiveVersion: true },
        { $set: { isActiveVersion: false } },
        { session },
      );
      await DocumentChunk.updateMany(
        { groupId: group._id, userId },
        { $set: { isActiveVersion: false } },
        { session },
      );

      const document = new Document({
        _id: documentId,
        groupId: group._id,
        userId,
        originalFilename,
        mimeType,
        fileSize: file.size,
        storagePath: persistedPath,
        versionNumber: createdVersion,
        isActiveVersion: true,
        status: "uploading",
      });
      await document.save({ session });
      createdGroupId = group._id;
    });
  } catch (error: unknown) {
    if (storagePath !== undefined) {
      await cleanupFailedUpload(storagePath);
    }
    if (error instanceof HttpError) {
      response.status(error.statusCode).json({ error: error.message });
      return;
    }
    if (isDuplicateKeyError(error)) {
      response.status(409).json({ error: "A document group with this filename already exists; retry the upload." });
      return;
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (createdGroupId === undefined || storagePath === undefined) {
    throw new Error("Upload transaction completed without a document record.");
  }

  startDocumentPipeline({
    documentId,
    groupId: createdGroupId,
    userId,
    storagePath,
    extension,
    originalFilename,
    versionNumber: createdVersion,
  });
  response.status(202).json({
    documentId: documentId.toHexString(),
    groupId: createdGroupId.toHexString(),
    versionNumber: createdVersion,
    status: "uploading",
  });
});

router.get("/:id/status", requireAuth, async (request, response) => {
  const userId = request.userId;
  const documentId = parseObjectId(getSingleParam(request.params.id));
  if (userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  if (documentId === undefined) {
    response.status(400).json({ error: "Invalid document ID." });
    return;
  }

  const document = await Document.findOne({ _id: documentId, userId }).select("_id status");
  if (document === null) {
    response.status(404).json({ error: "Document not found." });
    return;
  }
  response.status(200).json({ documentId: document._id.toHexString(), status: document.status });
});

router.delete("/groups/:groupId", requireAuth, async (request, response) => {
  const userId = request.userId;
  const groupId = parseObjectId(getSingleParam(request.params.groupId));
  if (userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  if (groupId === undefined) {
    response.status(400).json({ error: "Invalid group ID." });
    return;
  }

  const session = await mongoose.startSession();
  let deletedDocuments: DeletedDocumentSummary[] = [];
  let purgedChunksCount = 0;
  let groupFound = false;
  try {
    await session.withTransaction(async () => {
      deletedDocuments = [];
      purgedChunksCount = 0;
      groupFound = false;
      const group = await DocumentGroup.findOne({ _id: groupId, userId }).session(session);
      if (group === null) {
        return;
      }
      groupFound = true;

      const documents = await Document.find({ groupId, userId }).select("_id storagePath").session(session);
      deletedDocuments = documents.map((document) => ({
        id: document._id,
        storagePath: document.storagePath,
      }));
      const deletion = await DocumentChunk.deleteMany({ groupId, userId }, { session });
      purgedChunksCount = deletion.deletedCount;
      await Document.deleteMany({ groupId, userId }, { session });
      await DocumentGroup.deleteOne({ _id: groupId, userId }, { session });
    });
  } finally {
    await session.endSession();
  }

  if (!groupFound) {
    response.status(404).json({ error: "Document group not found." });
    return;
  }

  const remainingChunks = await DocumentChunk.countDocuments({ groupId, userId });
  if (remainingChunks !== 0) {
    throw new Error(`Group hard-delete verification failed: ${remainingChunks} chunks remain.`);
  }
  await removeDeletedFiles(deletedDocuments);
  response.status(200).json({
    deletedDocumentIds: deletedDocuments.map((document) => document.id.toHexString()),
    purgedChunksCount,
    remainingChunks,
    fileRemoved: true,
  });
});

router.delete("/:id", requireAuth, async (request, response) => {
  const userId = request.userId;
  const documentId = parseObjectId(getSingleParam(request.params.id));
  if (userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  if (documentId === undefined) {
    response.status(400).json({ error: "Invalid document ID." });
    return;
  }

  const session = await mongoose.startSession();
  let deleted: DeletedDocumentSummary | undefined;
  let purgedChunksCount = 0;
  try {
    await session.withTransaction(async () => {
      deleted = undefined;
      purgedChunksCount = 0;
      const document = await Document.findOne({ _id: documentId, userId }).session(session);
      if (document === null) {
        return;
      }
      const deletion = await DocumentChunk.deleteMany({ documentId, userId }, { session });
      purgedChunksCount = deletion.deletedCount;
      await Document.deleteOne({ _id: documentId, userId }, { session });
      const otherDocuments = await Document.exists({ groupId: document.groupId, userId }).session(session);
      if (otherDocuments === null) {
        await DocumentGroup.deleteOne({ _id: document.groupId, userId }, { session });
      }
      deleted = { id: document._id, storagePath: document.storagePath };
    });
  } finally {
    await session.endSession();
  }

  if (deleted === undefined) {
    response.status(404).json({ error: "Document not found." });
    return;
  }

  const remainingChunks = await DocumentChunk.countDocuments({ documentId, userId });
  if (remainingChunks !== 0) {
    throw new Error(`Document hard-delete verification failed: ${remainingChunks} chunks remain.`);
  }
  await removeDeletedFiles([deleted]);
  response.status(200).json({
    deletedDocumentId: deleted.id.toHexString(),
    purgedChunksCount,
    remainingChunks,
    fileRemoved: true,
  });
});

router.get("/:id/file", requireAuth, async (request, response, next) => {
  const userId = request.userId;
  const documentId = parseObjectId(getSingleParam(request.params.id));
  if (userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  if (documentId === undefined) {
    response.status(400).json({ error: "Invalid document ID." });
    return;
  }

  const document = await Document.findOne({ _id: documentId, userId }).select(
    "storagePath originalFilename mimeType fileSize",
  );
  if (document === null) {
    response.status(404).json({ error: "Document not found." });
    return;
  }

  const filePath = getStoredFilePath(document.storagePath);
  const safeFilename = basename(document.originalFilename).replace(/[^\x20-\x7e]|["\\;\r\n]/g, "_");
  response.setHeader("Content-Type", document.mimeType);
  response.setHeader("Content-Length", document.fileSize);
  response.setHeader(
    "Content-Disposition",
    `inline; filename="${safeFilename}"; filename*=UTF-8''${encodeRfc5987(document.originalFilename)}`,
  );
  const stream = createReadStream(filePath);
  stream.once("error", (error: NodeJS.ErrnoException) => {
    if (response.headersSent) {
      response.destroy(error);
      return;
    }
    if (error.code === "ENOENT") {
      response.status(404).json({ error: "Document file not found." });
      return;
    }
    next(error);
  });
  stream.pipe(response);
});

router.use((error: unknown, _request: Request, response: Response, next: NextFunction) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof multer.MulterError) {
    const statusCode = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    response.status(statusCode).json({
      error: error.code === "LIMIT_FILE_SIZE" ? "File exceeds the 25 MB upload limit." : error.message,
    });
    return;
  }
  if (error instanceof HttpError) {
    response.status(error.statusCode).json({ error: error.message });
    return;
  }
  logger.error({ err: error }, "Document route failed");
  response.status(500).json({ error: "An unexpected document error occurred." });
});

function getSingleParam(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function parseObjectId(value: string | undefined): Types.ObjectId | undefined {
  return value !== undefined && /^[a-f\d]{24}$/i.test(value) ? new Types.ObjectId(value) : undefined;
}

function getMimeType(extension: string): string {
  switch (extension) {
    case ".pdf":
      return "application/pdf";
    case ".docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case ".md":
    case ".markdown":
      return "text/markdown; charset=utf-8";
    default:
      return "text/plain; charset=utf-8";
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

async function cleanupFailedUpload(storagePath: string): Promise<void> {
  try {
    await removeStoredFile(storagePath);
  } catch (error: unknown) {
    logger.error({ err: error }, "Unable to clean up failed document upload");
  }
}

async function removeDeletedFiles(documents: readonly RemovedFile[]): Promise<void> {
  for (const document of documents) {
    await removeStoredFile(document.storagePath);
  }
}

export default router;
