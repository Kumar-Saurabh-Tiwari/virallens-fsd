import { createReadStream } from "node:fs";
import { basename } from "node:path";
import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import mongoose, { Types } from "mongoose";
import { z } from "zod";
import { logger } from "../logger.js";
import { Document, type DocumentBrief, type DocumentStatus } from "../models/document.js";
import { DocumentChunk } from "../models/documentChunk.js";
import { DocumentGroup, normalizeCanonicalKey } from "../models/documentGroup.js";
import { createRefinedDocumentPdf } from "../services/refinedPdf.js";
import { withOptionalTransaction } from "../utils/withOptionalTransaction.js";
import { requireAuth } from "./auth.js";
import {
  generateVersionDeltaSummary,
  hasConfiguredEmbeddingProvider,
  hasConfiguredLlm,
} from "../services/ingestion/ai.js";
import {
  getAllowedExtension,
  getStoredFilePath,
  isValidDocumentBuffer,
  persistUpload,
  removeStoredFile,
} from "../services/ingestion/fileStorage.js";
import { startDocumentPipeline } from "../services/ingestion/pipeline.js";
import {
  compareVersionSections,
  type VersionComparisonChunk,
} from "../services/versionComparison.js";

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

interface DocumentListProjection {
  documentId: string;
  groupId: string;
  groupTitle: string;
  filename: string;
  versionNumber: number;
  versionCount: number;
  status: DocumentStatus;
  createdAt: Date;
  pageCount: number;
  brief?: DocumentBrief;
  legacySummary?: string;
  legacySuggestedQuestions: string[];
  securityFlags: string[];
  tableCount: number;
  chunkCount: number;
  totalChunkCount: number;
}

interface DocumentVersionMetadata {
  documentId: string;
  versionNumber: number;
  filename: string;
  createdAt: Date;
  pageCount: number;
}

router.get("/", requireAuth, async (request, response) => {
  const userId = request.userId;
  if (userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  const results = await Document.aggregate<DocumentListProjection>([
    { $match: { userId, isActiveVersion: true } },
    { $sort: { createdAt: -1 } },
    { $limit: 100 },
    {
      $lookup: {
        from: DocumentGroup.collection.name,
        let: { groupId: "$groupId", ownerId: "$userId" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$_id", "$$groupId"] },
                  { $eq: ["$userId", "$$ownerId"] },
                ],
              },
            },
          },
          { $project: { title: 1 } },
        ],
        as: "group",
      },
    },
    { $unwind: "$group" },
    {
      $lookup: {
        from: Document.collection.name,
        let: { groupId: "$groupId", ownerId: "$userId" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$groupId", "$$groupId"] },
                  { $eq: ["$userId", "$$ownerId"] },
                ],
              },
            },
          },
          { $count: "count" },
        ],
        as: "versions",
      },
    },
    {
      $lookup: {
        from: DocumentChunk.collection.name,
        let: { documentId: "$_id", ownerId: "$userId" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$documentId", "$$documentId"] },
                  { $eq: ["$userId", "$$ownerId"] },
                  { $eq: ["$isActiveVersion", true] },
                ],
              },
            },
          },
          {
            $project: {
              contentType: 1,
              pageNumber: 1,
              content: {
                $cond: [{ $eq: ["$contentType", "table"] }, "$content", null],
              },
              tableIndex: 1,
            },
          },
          {
            $group: {
              _id: null,
              chunkCount: { $sum: 1 },
              tableKeys: {
                $addToSet: {
                  $cond: [
                    { $eq: ["$contentType", "table"] },
                    {
                      $cond: [
                        { $isNumber: "$tableIndex" },
                        { $concat: ["index:", { $toString: "$tableIndex" }] },
                        {
                          $concat: [
                            "legacy:",
                            { $toString: "$pageNumber" },
                            ":",
                            { $arrayElemAt: [{ $split: ["$content", "\n"] }, 0] },
                          ],
                        },
                      ],
                    },
                    null,
                  ],
                },
              },
            },
          },
        ],
        as: "chunkStats",
      },
    },
    {
      $lookup: {
        from: DocumentChunk.collection.name,
        let: { groupId: "$groupId", ownerId: "$userId" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$groupId", "$$groupId"] },
                  { $eq: ["$userId", "$$ownerId"] },
                ],
              },
            },
          },
          { $count: "count" },
        ],
        as: "allVersionChunkStats",
      },
    },
    {
      $project: {
        _id: 0,
        documentId: { $toString: "$_id" },
        groupId: { $toString: "$groupId" },
        groupTitle: "$group.title",
        filename: "$originalFilename",
        versionNumber: 1,
        versionCount: { $ifNull: [{ $arrayElemAt: ["$versions.count", 0] }, 0] },
        status: 1,
        createdAt: 1,
        pageCount: 1,
        brief: 1,
        legacySummary: "$summary",
        legacySuggestedQuestions: { $ifNull: ["$suggestedQuestions", []] },
        securityFlags: { $ifNull: ["$securityFlags", []] },
        chunkCount: { $ifNull: [{ $arrayElemAt: ["$chunkStats.chunkCount", 0] }, 0] },
        totalChunkCount: {
          $ifNull: [{ $arrayElemAt: ["$allVersionChunkStats.count", 0] }, 0],
        },
        tableCount: {
          $size: {
            $setDifference: [
              { $ifNull: [{ $arrayElemAt: ["$chunkStats.tableKeys", 0] }, []] },
              [null],
            ],
          },
        },
      },
    },
  ]);
  response.status(200).json({
    documents: results.map(({ legacySummary, legacySuggestedQuestions, ...document }) => ({
      ...document,
      brief: document.brief ?? (
        legacySummary?.trim()
          ? {
              tldr: legacySummary,
              documentType: "Legacy document",
              keyMetrics: [],
              keyEntities: [],
              suggestedQuestions: legacySuggestedQuestions,
            }
          : null
      ),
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

router.get("/groups/:groupId/compare", requireAuth, async (request, response) => {
  const userId = request.userId;
  const groupId = parseObjectId(getSingleParam(request.params.groupId));
  if (userId === undefined) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  if (groupId === undefined) {
    response.status(400).json({ error: "Invalid document group ID." });
    return;
  }

  const activeDocument = await Document.findOne({
    groupId,
    userId,
    isActiveVersion: true,
  })
    .select("_id versionNumber originalFilename createdAt pageCount status versionDeltaSummary")
    .lean();
  if (activeDocument === null) {
    response.status(404).json({ error: "No active document version was found for this group." });
    return;
  }
  if (activeDocument.status !== "ready") {
    response.status(409).json({ error: "The active document version must finish processing before comparison." });
    return;
  }

  const activeVersion = toVersionMetadata(activeDocument);
  const previousDocument = activeDocument.versionNumber > 1
    ? await Document.findOne({
        groupId,
        userId,
        versionNumber: activeDocument.versionNumber - 1,
      })
        .select("_id versionNumber originalFilename createdAt pageCount status")
        .lean()
    : null;
  if (previousDocument === null) {
    const unavailablePreviousSummary = activeDocument.versionNumber === 1
      ? "This is the first version in this document group. There is no earlier version to compare."
      : "The immediately preceding version is unavailable. No version-to-version text comparison could be produced.";
    const changeSummary = await cacheVersionDeltaSummary(
      userId,
      activeDocument._id,
      activeDocument.versionDeltaSummary,
      unavailablePreviousSummary,
    );
    response.status(200).json({
      activeVersion,
      previousVersion: null,
      addedSections: [],
      removedSections: [],
      omittedSections: { added: 0, removed: 0 },
      changeSummary,
    });
    return;
  }
  if (previousDocument.status !== "ready") {
    response.status(409).json({ error: "The previous document version must finish processing before comparison." });
    return;
  }

  const previousVersion = toVersionMetadata(previousDocument);
  const chunks = await DocumentChunk.find({
    userId,
    documentId: { $in: [activeDocument._id, previousDocument._id] },
  })
    .select("documentId chunkIndex pageNumber content contentType sectionHeading")
    .sort({ documentId: 1, chunkIndex: 1 })
    .lean();
  const activeDocumentId = activeDocument._id.toHexString();
  const activeChunks: VersionComparisonChunk[] = [];
  const previousChunks: VersionComparisonChunk[] = [];
  for (const chunk of chunks) {
    const comparableChunk: VersionComparisonChunk = {
      pageNumber: chunk.pageNumber,
      content: chunk.content,
      contentType: chunk.contentType,
      ...(chunk.sectionHeading === undefined ? {} : { sectionHeading: chunk.sectionHeading }),
    };
    if (chunk.documentId.toHexString() === activeDocumentId) {
      activeChunks.push(comparableChunk);
    } else {
      previousChunks.push(comparableChunk);
    }
  }

  const diff = compareVersionSections(activeChunks, previousChunks);
  let changeSummary = activeDocument.versionDeltaSummary?.trim();
  if (!changeSummary) {
    const generatedSummary =
      diff.addedSections.length === 0 && diff.removedSections.length === 0
        ? "No text or table-row differences were found between these versions. The extracted content appears unchanged."
        : await generateVersionDeltaSummary(
            JSON.stringify({
              addedSections: diff.addedSections,
              removedSections: diff.removedSections,
              omittedSections: diff.omittedSections,
            }),
          );
    changeSummary = await cacheVersionDeltaSummary(
      userId,
      activeDocument._id,
      undefined,
      generatedSummary,
    );
  }
  response.status(200).json({
    activeVersion,
    previousVersion,
    addedSections: diff.addedSections,
    removedSections: diff.removedSections,
    omittedSections: diff.omittedSections,
    changeSummary,
  });
});

router.get("/:id/sections", requireAuth, async (request, response) => {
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

  const document = await Document.findOne({ _id: documentId, userId })
    .select("_id groupId versionNumber originalFilename isActiveVersion pageCount status")
    .lean();
  if (document === null) {
    response.status(404).json({ error: "Document not found." });
    return;
  }
  if (document.status !== "ready") {
    response.status(409).json({ error: "Document sections are available after processing is complete." });
    return;
  }

  const chunks = await DocumentChunk.find({ documentId, userId })
    .select("_id chunkIndex pageNumber content contentType sectionHeading tableIndex")
    .sort({ chunkIndex: 1 })
    .lean();

  response.status(200).json({
    document: {
      documentId: document._id.toHexString(),
      groupId: document.groupId.toHexString(),
      versionNumber: document.versionNumber,
      filename: document.originalFilename,
      isActiveVersion: document.isActiveVersion,
      pageCount: document.pageCount,
    },
    sections: chunks.map((chunk) => ({
      sectionId: chunk._id.toHexString(),
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.pageNumber,
      content: chunk.content,
      contentType: chunk.contentType,
      ...(chunk.sectionHeading === undefined ? {} : { sectionHeading: chunk.sectionHeading }),
      ...(chunk.tableIndex === undefined ? {} : { tableIndex: chunk.tableIndex }),
    })),
  });
});

router.get("/:id/export-pdf", requireAuth, async (request, response, next) => {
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

  const document = await Document.findOne({ _id: documentId, userId })
    .select(
      "_id originalFilename versionNumber isActiveVersion brief securityFlags pageCount createdAt status",
    )
    .lean();
  if (document === null) {
    response.status(404).json({ error: "Document not found." });
    return;
  }
  if (document.status !== "ready") {
    response.status(409).json({ error: "Document export is available after processing is complete." });
    return;
  }

  const chunks = await DocumentChunk.find({ documentId, userId })
    .select("chunkIndex pageNumber content contentType sectionHeading")
    .sort({ chunkIndex: 1 })
    .lean();
  const pdf = createRefinedDocumentPdf(document, chunks);
  pdf.once("error", next);

  const baseFilename = basename(document.originalFilename).replace(/\.[^.]+$/, "");
  const safeFilename = baseFilename
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "document";
  response.setHeader("Content-Type", "application/pdf");
  response.setHeader(
    "Content-Disposition",
    `attachment; filename="${safeFilename}_v${document.versionNumber}_Refined.pdf"`,
  );
  pdf.pipe(response);
  pdf.end();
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

  const deletion = await withOptionalTransaction(async (session) => {
    const groupQuery = DocumentGroup.findOne({ _id: groupId, userId });
    if (session !== undefined) {
      groupQuery.session(session);
    }
    const group = await groupQuery;
    if (group === null) {
      return undefined;
    }

    const documentsQuery = Document.find({ groupId, userId }).select("_id storagePath");
    if (session !== undefined) {
      documentsQuery.session(session);
    }
    const documents = await documentsQuery;
    const docIds = documents.map((document) => document._id);
    const sessionOptions = session === undefined ? {} : { session };
    const purgedChunksCount = await DocumentChunk.countDocuments({
      documentId: { $in: docIds },
      userId,
    }).session(session ?? null);
    await DocumentChunk.deleteMany(
      { documentId: { $in: docIds }, userId },
      sessionOptions,
    );
    await Document.deleteMany({ _id: { $in: docIds }, userId }, sessionOptions);
    await DocumentGroup.deleteOne({ _id: groupId, userId }, sessionOptions);
    return { documents, docIds, purgedChunksCount };
  });

  if (deletion === undefined) {
    response.status(404).json({ error: "Document group not found." });
    return;
  }

  const remainingChunks = await DocumentChunk.countDocuments({
    documentId: { $in: deletion.docIds },
  });
  if (remainingChunks !== 0) {
    throw new Error(`Group hard-delete verification failed: ${remainingChunks} chunks remain.`);
  }
  const filesRemoved = await removeDeletedFiles(deletion.documents);
  response.status(200).json({
    success: true,
    deletedDocumentIds: deletion.docIds.map((id) => id.toHexString()),
    purgedChunksCount: deletion.purgedChunksCount,
    remainingChunks,
    filesRemoved,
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

  const deletion = await withOptionalTransaction(async (session) => {
    const documentQuery = Document.findOne({ _id: documentId, userId });
    if (session !== undefined) {
      documentQuery.session(session);
    }
    const document = await documentQuery;
    if (document === null) {
      return undefined;
    }

    const sessionOptions = session === undefined ? {} : { session };
    const purgedChunksCount = await DocumentChunk.countDocuments({ documentId, userId })
      .session(session ?? null);
    await DocumentChunk.deleteMany({ documentId, userId }, sessionOptions);
    await Document.deleteMany({ _id: { $in: [document._id] }, userId }, sessionOptions);

    const remainingDocumentsQuery = Document.find({ groupId: document.groupId, userId })
      .sort({ versionNumber: -1, createdAt: -1 });
    if (session !== undefined) {
      remainingDocumentsQuery.session(session);
    }
    const remainingDocuments = await remainingDocumentsQuery;
    if (remainingDocuments.length === 0) {
      await DocumentGroup.deleteOne({ _id: document.groupId, userId }, sessionOptions);
    } else if (document.isActiveVersion) {
      const promotedDocument = remainingDocuments[0];
      if (promotedDocument === undefined) {
        throw new Error("Unable to select a remaining document version.");
      }
      await Document.updateMany(
        { groupId: document.groupId, userId },
        { $set: { isActiveVersion: false } },
        sessionOptions,
      );
      await DocumentChunk.updateMany(
        { groupId: document.groupId, userId },
        { $set: { isActiveVersion: false } },
        sessionOptions,
      );
      await Document.updateOne(
        { _id: promotedDocument._id, userId },
        { $set: { isActiveVersion: true, versionDeltaSummary: "" } },
        sessionOptions,
      );
      await DocumentChunk.updateMany(
        { documentId: promotedDocument._id, userId },
        { $set: { isActiveVersion: true } },
        sessionOptions,
      );
    }

    return {
      document: { id: document._id, storagePath: document.storagePath },
      purgedChunksCount,
    };
  });

  if (deletion === undefined) {
    response.status(404).json({ error: "Document not found." });
    return;
  }

  const remainingChunks = await DocumentChunk.countDocuments({
    documentId: { $in: [deletion.document.id] },
  });
  if (remainingChunks !== 0) {
    throw new Error(`Document hard-delete verification failed: ${remainingChunks} chunks remain.`);
  }
  const filesRemoved = await removeDeletedFiles([deletion.document]);
  response.status(200).json({
    success: true,
    deletedDocumentIds: [deletion.document.id.toHexString()],
    purgedChunksCount: deletion.purgedChunksCount,
    remainingChunks,
    filesRemoved,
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

function toVersionMetadata(document: {
  _id: Types.ObjectId;
  versionNumber: number;
  originalFilename: string;
  createdAt: Date;
  pageCount: number;
}): DocumentVersionMetadata {
  return {
    documentId: document._id.toHexString(),
    versionNumber: document.versionNumber,
    filename: document.originalFilename,
    createdAt: document.createdAt,
    pageCount: document.pageCount,
  };
}

async function cacheVersionDeltaSummary(
  userId: Types.ObjectId,
  activeDocumentId: Types.ObjectId,
  currentSummary: string | undefined,
  generatedSummary: string,
): Promise<string> {
  const cachedSummary = currentSummary?.trim();
  if (cachedSummary) {
    return cachedSummary;
  }

  const updated = await Document.findOneAndUpdate(
    {
      _id: activeDocumentId,
      userId,
      isActiveVersion: true,
      versionDeltaSummary: { $in: [null, ""] },
    },
    { $set: { versionDeltaSummary: generatedSummary } },
    { returnDocument: "after" },
  )
    .select("versionDeltaSummary")
    .lean();
  if (updated?.versionDeltaSummary?.trim()) {
    return updated.versionDeltaSummary.trim();
  }

  const stillActive = await Document.findOne({
    _id: activeDocumentId,
    userId,
    isActiveVersion: true,
  })
    .select("versionDeltaSummary")
    .lean();
  if (stillActive === null) {
    throw new HttpError("The active document version changed during comparison. Retry the request.", 409);
  }
  const concurrentSummary = stillActive.versionDeltaSummary?.trim();
  if (concurrentSummary) {
    return concurrentSummary;
  }
  throw new Error("Unable to persist the document comparison summary.");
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

async function removeDeletedFiles(documents: readonly RemovedFile[]): Promise<number> {
  let filesRemoved = 0;
  const storagePaths = new Set(documents.map((document) => document.storagePath));
  for (const storagePath of storagePaths) {
    if (await removeStoredFile(storagePath)) {
      filesRemoved += 1;
    }
  }
  return filesRemoved;
}

export default router;
