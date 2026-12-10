import { performance } from "node:perf_hooks";
import type { PipelineStage } from "mongoose";
import { Types } from "mongoose";
import { logger } from "../../logger.js";
import { Document } from "../../models/document.js";
import { DocumentChunk } from "../../models/documentChunk.js";
import { generateEmbeddings } from "../ingestion/ai.js";
import { fuseRankedCandidates, shouldAbstain, VECTOR_CONFIDENCE_THRESHOLD, WEAK_TEXT_SCORE_THRESHOLD } from "./fusion.js";
import type {
  ChunkScoreTrace,
  RetrieveChunksOptions,
  RetrievalResult,
  RetrievalTrace,
  SearchCandidate,
} from "./types.js";

const resultLimit = 15;
const fusedLimit = 6;

export async function retrieveChunks(options: RetrieveChunksOptions): Promise<RetrievalResult> {
  const startedAt = performance.now();
  if (options.documentIds !== undefined && options.documentIds.length === 0) {
    const trace = createEmptyTrace(performance.now() - startedAt);
    return { chunks: [], abstained: true, trace };
  }

  const embeddingStartedAt = performance.now();
  const [queryVector] = await generateEmbeddings([options.query]);
  const embeddingLatencyMs = performance.now() - embeddingStartedAt;
  if (queryVector === undefined) {
    throw new Error("Embedding service returned no query vector.");
  }

  const [vectorResult, keywordResult] = await Promise.all([
    measure(() => runVectorSearch(options, queryVector)),
    measure(() => runKeywordSearch(options)),
  ]);
  const vectorCandidates = vectorResult.value;
  const keywordCandidates = keywordResult.value.candidates;

  const candidateDocumentIds = uniqueDocumentIds([...vectorCandidates, ...keywordCandidates]);
  const liveDocuments = candidateDocumentIds.length === 0
    ? []
    : await Document.find({
        _id: { $in: candidateDocumentIds },
        userId: options.userId,
        isActiveVersion: true,
      }).select("_id");
  const liveDocumentIds = new Set(liveDocuments.map((document) => document._id.toHexString()));
  const liveVectorCandidates = filterVerifiedCandidates(vectorCandidates, options.userId, liveDocumentIds);
  const liveKeywordCandidates = filterVerifiedCandidates(keywordCandidates, options.userId, liveDocumentIds);
  const fused = fuseRankedCandidates(liveVectorCandidates, liveKeywordCandidates).slice(0, fusedLimit);
  const abstained = shouldAbstain(fused);
  const top = fused[0];

  const trace: RetrievalTrace = {
    latencyMs: performance.now() - startedAt,
    embeddingLatencyMs,
    vectorLatencyMs: vectorResult.durationMs,
    keywordLatencyMs: keywordResult.durationMs,
    vectorCandidateCount: vectorCandidates.length,
    keywordCandidateCount: keywordCandidates.length,
    uniqueCandidateDocumentCount: candidateDocumentIds.length,
    liveDocumentCount: liveDocuments.length,
    consistencyGuardDiscardedChunkCount:
      vectorCandidates.length + keywordCandidates.length -
      liveVectorCandidates.length - liveKeywordCandidates.length,
    textSearchFallback: keywordResult.value.usedFallback,
    vectorScores: liveVectorCandidates.map((candidate, index) => toScoreTrace(candidate, index, "vector")),
    keywordScores: liveKeywordCandidates.map((candidate, index) => toScoreTrace(candidate, index, "keyword")),
    fusedScores: fused.map(toFusedScoreTrace),
    confidence: {
      vectorThreshold: VECTOR_CONFIDENCE_THRESHOLD,
      weakTextThreshold: WEAK_TEXT_SCORE_THRESHOLD,
      topVectorScore: top?.vectorScore ?? null,
      topTextScore: top?.textScore ?? null,
      abstained,
    },
  };

  return { chunks: fused, abstained, trace };
}

async function runVectorSearch(
  options: RetrieveChunksOptions,
  queryVector: number[],
): Promise<SearchCandidate[]> {
  const filter = {
    userId: options.userId,
    isActiveVersion: true,
    ...(options.documentIds === undefined ? {} : { documentId: { $in: options.documentIds } }),
  };
  const pipeline: PipelineStage[] = [
    {
      $vectorSearch: {
        index: "chunk_vector_index",
        path: "embedding",
        queryVector,
        numCandidates: 100,
        limit: resultLimit,
        filter,
      },
    },
    {
      $project: {
        _id: 1,
        documentId: 1,
        userId: 1,
        isActiveVersion: 1,
        filename: 1,
        versionNumber: 1,
        pageNumber: 1,
        content: 1,
        contentType: 1,
        sectionHeading: 1,
        vectorScore: { $meta: "vectorSearchScore" },
      },
    },
  ];
  return DocumentChunk.aggregate<SearchCandidate>(pipeline).exec();
}

async function runKeywordSearch(
  options: RetrieveChunksOptions,
): Promise<{ candidates: SearchCandidate[]; usedFallback: boolean }> {
  try {
    return { candidates: await runAtlasTextSearch(options), usedFallback: false };
  } catch (error: unknown) {
    if (!isSearchIndexUnavailable(error)) {
      throw error;
    }
    logger.warn({ err: error }, "Atlas text index is not ready; using tenant-scoped regex fallback");
    return { candidates: await runRegexFallback(options), usedFallback: true };
  }
}

async function runAtlasTextSearch(options: RetrieveChunksOptions): Promise<SearchCandidate[]> {
  const filters: Record<string, unknown>[] = [
    { equals: { path: "userId", value: options.userId } },
    { equals: { path: "isActiveVersion", value: true } },
  ];
  if (options.documentIds !== undefined) {
    filters.push({ in: { path: "documentId", value: options.documentIds } });
  }

  const pipeline: PipelineStage[] = [
    {
      $search: {
        index: "chunk_text_index",
        compound: {
          filter: filters,
          must: [
            {
              text: {
                query: options.query,
                path: ["content", "sectionHeading"],
              },
            },
          ],
        },
      },
    },
    { $limit: resultLimit },
    {
      $project: {
        _id: 1,
        documentId: 1,
        userId: 1,
        isActiveVersion: 1,
        filename: 1,
        versionNumber: 1,
        pageNumber: 1,
        content: 1,
        contentType: 1,
        sectionHeading: 1,
        textScore: { $meta: "searchScore" },
      },
    },
  ];
  return DocumentChunk.aggregate<SearchCandidate>(pipeline).exec();
}

async function runRegexFallback(options: RetrieveChunksOptions): Promise<SearchCandidate[]> {
  const pattern = escapeRegularExpression(options.query.trim());
  const match = {
    userId: options.userId,
    isActiveVersion: true,
    ...(options.documentIds === undefined ? {} : { documentId: { $in: options.documentIds } }),
    $or: [
      { content: { $regex: pattern, $options: "i" } },
      { sectionHeading: { $regex: pattern, $options: "i" } },
    ],
  };
  const pipeline: PipelineStage[] = [
    { $match: match },
    { $limit: resultLimit },
    {
      $project: {
        _id: 1,
        documentId: 1,
        userId: 1,
        isActiveVersion: 1,
        filename: 1,
        versionNumber: 1,
        pageNumber: 1,
        content: 1,
        contentType: 1,
        sectionHeading: 1,
        textScore: { $literal: 0 },
      },
    },
  ];
  return DocumentChunk.aggregate<SearchCandidate>(pipeline).exec();
}

function uniqueDocumentIds(candidates: readonly SearchCandidate[]): Types.ObjectId[] {
  const ids = new Map<string, Types.ObjectId>();
  for (const candidate of candidates) {
    ids.set(candidate.documentId.toHexString(), candidate.documentId);
  }
  return [...ids.values()];
}

function filterVerifiedCandidates(
  candidates: readonly SearchCandidate[],
  userId: Types.ObjectId,
  liveDocumentIds: ReadonlySet<string>,
): SearchCandidate[] {
  const expectedUserId = userId.toHexString();
  return candidates.filter(
    (candidate) =>
      candidate.userId.toHexString() === expectedUserId &&
      candidate.isActiveVersion &&
      liveDocumentIds.has(candidate.documentId.toHexString()),
  );
}

function toScoreTrace(
  candidate: SearchCandidate,
  index: number,
  mode: "vector" | "keyword",
): ChunkScoreTrace {
  return {
    chunkId: candidate._id.toHexString(),
    documentId: candidate.documentId.toHexString(),
    filename: candidate.filename,
    versionNumber: candidate.versionNumber,
    pageNumber: candidate.pageNumber,
    ...(mode === "vector" && candidate.vectorScore !== undefined
      ? { vectorScore: candidate.vectorScore }
      : {}),
    ...(mode === "keyword" && candidate.textScore !== undefined
      ? { textScore: candidate.textScore }
      : {}),
    rrfScore: 1 / (60 + index + 1),
  };
}

function toFusedScoreTrace(candidate: SearchCandidate & { rrfScore: number }): ChunkScoreTrace {
  return {
    chunkId: candidate._id.toHexString(),
    documentId: candidate.documentId.toHexString(),
    filename: candidate.filename,
    versionNumber: candidate.versionNumber,
    pageNumber: candidate.pageNumber,
    ...(candidate.vectorScore === undefined ? {} : { vectorScore: candidate.vectorScore }),
    ...(candidate.textScore === undefined ? {} : { textScore: candidate.textScore }),
    rrfScore: candidate.rrfScore,
  };
}

function createEmptyTrace(latencyMs: number): RetrievalTrace {
  return {
    latencyMs,
    embeddingLatencyMs: 0,
    vectorLatencyMs: 0,
    keywordLatencyMs: 0,
    vectorCandidateCount: 0,
    keywordCandidateCount: 0,
    uniqueCandidateDocumentCount: 0,
    liveDocumentCount: 0,
    consistencyGuardDiscardedChunkCount: 0,
    textSearchFallback: false,
    vectorScores: [],
    keywordScores: [],
    fusedScores: [],
    confidence: {
      vectorThreshold: VECTOR_CONFIDENCE_THRESHOLD,
      weakTextThreshold: WEAK_TEXT_SCORE_THRESHOLD,
      topVectorScore: null,
      topTextScore: null,
      abstained: true,
    },
  };
}

async function measure<T>(operation: () => Promise<T>): Promise<{ value: T; durationMs: number }> {
  const startedAt = performance.now();
  const value = await operation();
  return { value, durationMs: performance.now() - startedAt };
}

function escapeRegularExpression(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isSearchIndexUnavailable(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const message = "message" in error && typeof error.message === "string" ? error.message : "";
  const code = "code" in error ? error.code : undefined;
  return (
    code === 27 ||
    code === 6047401 ||
    /(?:search|atlas).{0,80}(?:index).{0,50}(?:not found|does not exist|not ready|building|unavailable)|(?:index).{0,50}(?:still building|not available)/i.test(
      message,
    )
  );
}
