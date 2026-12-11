import { performance } from "node:perf_hooks";
import type { PipelineStage } from "mongoose";
import { Types } from "mongoose";
import { logger } from "../../logger.js";
import { Document } from "../../models/document.js";
import { DocumentChunk } from "../../models/documentChunk.js";
import { generateEmbeddings } from "../ingestion/ai.js";
import { fuseRankedCandidates, VECTOR_CONFIDENCE_THRESHOLD, WEAK_TEXT_SCORE_THRESHOLD } from "./fusion.js";
import { getLocalSearchTerms, isAtlasSearchUnavailable } from "./searchCompatibility.js";
import { planRetrieval } from "./queryPlanning.js";
import type {
  ActiveDocumentOverview,
  ConversationEntry,
} from "./queryPlanning.js";
import type {
  ChunkScoreTrace,
  RetrieveChunksOptions,
  RetrievalResult,
  RetrievalTrace,
  SearchCandidate,
} from "./types.js";

const resultLimit = 15;
const specificLookupLimit = 8;
const multiPartLimit = 10;

export async function retrieveChunks(options: RetrieveChunksOptions): Promise<RetrievalResult> {
  const startedAt = performance.now();
  const plan = await planRetrieval(
    options.query,
    options.conversationHistory.slice(-4),
    options.activeDocuments,
  );
  const documentIds = options.activeDocuments.map((document) => new Types.ObjectId(document.documentId));

  if (documentIds.length === 0 || options.documentIds?.length === 0) {
    const trace = createEmptyTrace(performance.now() - startedAt, plan.intent, plan.rewrittenQuery);
    return { chunks: [], abstained: true, trace };
  }

  let vectorCandidates: SearchCandidate[] = [];
  let keywordCandidates: SearchCandidate[] = [];
  let carriedCandidates: SearchCandidate[] = [];
  let textSearchFallback = false;
  let embeddingLatencyMs = 0;
  let vectorLatencyMs = 0;
  let keywordLatencyMs = 0;

  if (plan.intent === "overview_or_explain_doc") {
    const overviewChunks = await loadOpeningChunks(options, documentIds);
    keywordCandidates = overviewChunks.map((candidate) => ({
      ...candidate,
      textScore: 1,
    }));
  } else {
    const queryTexts = plan.intent === "multi_part_analysis"
      ? plan.subQueries
      : [plan.rewrittenQuery];
    const embeddingStartedAt = performance.now();
    const queryVectors = await generateEmbeddings(queryTexts);
    embeddingLatencyMs = performance.now() - embeddingStartedAt;
    if (queryVectors.length !== queryTexts.length) {
      throw new Error("Embedding service returned an incomplete query-vector batch.");
    }

    const searches = await Promise.all(queryTexts.map(async (query, index) => {
      const queryVector = queryVectors[index];
      if (queryVector === undefined) {
        throw new Error("Embedding service returned no query vector.");
      }
      return runHybridSearch(options, query, queryVector);
    }));
    vectorLatencyMs = Math.max(0, ...searches.map((search) => search.vectorLatencyMs));
    keywordLatencyMs = Math.max(0, ...searches.map((search) => search.keywordLatencyMs));
    textSearchFallback = searches.some((search) => search.usedFallback);
    vectorCandidates = mergeRankedLists(searches.map((search) => search.vectorCandidates));
    keywordCandidates = mergeRankedLists(searches.map((search) => search.keywordCandidates));

    if (plan.intent === "follow_up_elaboration") {
      carriedCandidates = await loadCarriedForwardChunks(options, documentIds);
    }
  }

  const candidateCount = uniqueCandidates([
    ...vectorCandidates,
    ...keywordCandidates,
    ...carriedCandidates,
  ]).length;
  const allowedDocumentIds = new Set(documentIds.map((documentId) => documentId.toHexString()));
  const allCandidateDocumentIds = uniqueDocumentIds([
    ...vectorCandidates,
    ...keywordCandidates,
    ...carriedCandidates,
  ]).filter((documentId) => allowedDocumentIds.has(documentId.toHexString()));
  const liveDocuments = allCandidateDocumentIds.length === 0
    ? []
    : await Document.find({
        _id: { $in: allCandidateDocumentIds },
        userId: options.userId,
        isActiveVersion: true,
      }).select("_id");
  const liveDocumentIds = new Set(liveDocuments.map((document) => document._id.toHexString()));
  const liveVectorCandidates = filterVerifiedCandidates(vectorCandidates, options.userId, liveDocumentIds);
  const liveKeywordCandidates = filterVerifiedCandidates(keywordCandidates, options.userId, liveDocumentIds);
  const liveCarriedCandidates = filterVerifiedCandidates(carriedCandidates, options.userId, liveDocumentIds);
  const limit = plan.intent === "overview_or_explain_doc"
    ? keywordCandidates.length
    : plan.intent === "multi_part_analysis"
      ? multiPartLimit
      : specificLookupLimit;
  const fused = fuseRankedCandidates(
    liveVectorCandidates,
    liveKeywordCandidates,
    limit,
    liveCarriedCandidates,
  );
  const abstained = fused.length === 0;
  const top = fused[0];

  const trace: RetrievalTrace = {
    latencyMs: performance.now() - startedAt,
    embeddingLatencyMs,
    vectorLatencyMs,
    keywordLatencyMs,
    vectorCandidateCount: liveVectorCandidates.length,
    keywordCandidateCount: liveKeywordCandidates.length,
    uniqueCandidateDocumentCount: allCandidateDocumentIds.length,
    liveDocumentCount: liveDocuments.length,
    consistencyGuardDiscardedChunkCount:
      candidateCount - uniqueCandidates([
        ...liveVectorCandidates,
        ...liveKeywordCandidates,
        ...liveCarriedCandidates,
      ]).length,
    textSearchFallback,
    detectedIntent: plan.intent,
    rewrittenQuery: plan.rewrittenQuery,
    carriedForwardChunksCount: liveCarriedCandidates.length,
    totalChunksAnalyzed: fused.length,
    candidates: fused.map((candidate, index) => toCandidateTrace(candidate, index)),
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

async function runHybridSearch(
  options: RetrieveChunksOptions,
  query: string,
  queryVector: number[],
): Promise<{
  vectorCandidates: SearchCandidate[];
  keywordCandidates: SearchCandidate[];
  vectorLatencyMs: number;
  keywordLatencyMs: number;
  usedFallback: boolean;
}> {
  const [vectorResult, keywordResult] = await Promise.all([
    measure(() => runVectorSearch(options, queryVector)),
    measure(() => runKeywordSearch(options, query)),
  ]);
  return {
    vectorCandidates: vectorResult.value,
    keywordCandidates: keywordResult.value.candidates,
    vectorLatencyMs: vectorResult.durationMs,
    keywordLatencyMs: keywordResult.durationMs,
    usedFallback: keywordResult.value.usedFallback,
  };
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
        chunkIndex: 1,
        pageNumber: 1,
        content: 1,
        contentType: 1,
        sectionHeading: 1,
        vectorScore: { $meta: "vectorSearchScore" },
      },
    },
  ];
  try {
    return await DocumentChunk.aggregate<SearchCandidate>(pipeline).exec();
  } catch (error: unknown) {
    if (!isAtlasSearchUnavailable(error)) {
      throw error;
    }
    logger.warn({ err: error }, "Atlas Vector Search is unavailable; continuing with local text retrieval");
    return [];
  }
}

async function runKeywordSearch(
  options: RetrieveChunksOptions,
  query: string,
): Promise<{ candidates: SearchCandidate[]; usedFallback: boolean }> {
  try {
    return { candidates: await runAtlasTextSearch(options, query), usedFallback: false };
  } catch (error: unknown) {
    if (!isAtlasSearchUnavailable(error)) {
      throw error;
    }
    logger.warn({ err: error }, "Atlas Search is unavailable; using tenant-scoped local text retrieval");
    return { candidates: await runRegexFallback(options, query), usedFallback: true };
  }
}

async function runAtlasTextSearch(
  options: RetrieveChunksOptions,
  query: string,
): Promise<SearchCandidate[]> {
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
                query,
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
        chunkIndex: 1,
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

async function runRegexFallback(
  options: RetrieveChunksOptions,
  query: string,
): Promise<SearchCandidate[]> {
  const patterns = getLocalSearchTerms(query).map(escapeRegularExpression);
  if (patterns.length === 0) {
    return [];
  }
  const match = {
    userId: options.userId,
    isActiveVersion: true,
    ...(options.documentIds === undefined ? {} : { documentId: { $in: options.documentIds } }),
    $or: patterns.flatMap((pattern) => [
      { content: { $regex: pattern, $options: "i" } },
      { sectionHeading: { $regex: pattern, $options: "i" } },
    ]),
  };
  const pipeline: PipelineStage[] = [
    { $match: match },
    {
      $addFields: {
        textScore: {
          $divide: [
            {
              $sum: patterns.map((pattern) => ({
                $cond: [
                  {
                    $or: [
                      {
                        $regexMatch: {
                          input: { $ifNull: ["$content", ""] },
                          regex: pattern,
                          options: "i",
                        },
                      },
                      {
                        $regexMatch: {
                          input: { $ifNull: ["$sectionHeading", ""] },
                          regex: pattern,
                          options: "i",
                        },
                      },
                    ],
                  },
                  1,
                  0,
                ],
              })),
            },
            patterns.length,
          ],
        },
      },
    },
    { $sort: { textScore: -1, _id: 1 } },
    { $limit: resultLimit },
    {
      $project: {
        _id: 1,
        documentId: 1,
        userId: 1,
        isActiveVersion: 1,
        filename: 1,
        versionNumber: 1,
        chunkIndex: 1,
        pageNumber: 1,
        content: 1,
        contentType: 1,
        sectionHeading: 1,
        textScore: 1,
      },
    },
  ];
  return DocumentChunk.aggregate<SearchCandidate>(pipeline).exec();
}

async function loadOpeningChunks(
  options: RetrieveChunksOptions,
  documentIds: Types.ObjectId[],
): Promise<SearchCandidate[]> {
  return DocumentChunk.find({
    userId: options.userId,
    documentId: { $in: documentIds },
    isActiveVersion: true,
    chunkIndex: { $gte: 0, $lte: 7 },
  })
    .sort({ documentId: 1, chunkIndex: 1 })
    .limit(documentIds.length * 8)
    .select("_id documentId userId isActiveVersion filename versionNumber chunkIndex pageNumber content contentType sectionHeading")
    .lean<SearchCandidate[]>()
    .exec();
}

async function loadCarriedForwardChunks(
  options: RetrieveChunksOptions,
  documentIds: Types.ObjectId[],
): Promise<SearchCandidate[]> {
  const chunkIds = options.carriedForwardChunkIds ?? [];
  if (chunkIds.length === 0) {
    return [];
  }
  return DocumentChunk.find({
    _id: { $in: chunkIds },
    userId: options.userId,
    documentId: { $in: documentIds },
    isActiveVersion: true,
  })
    .select("_id documentId userId isActiveVersion filename versionNumber chunkIndex pageNumber content contentType sectionHeading")
    .lean<SearchCandidate[]>()
    .exec();
}

function mergeRankedLists(lists: readonly SearchCandidate[][]): SearchCandidate[] {
  const merged = new Map<string, { candidate: SearchCandidate; score: number }>();
  for (const list of lists) {
    list.forEach((candidate, index) => {
      const key = candidate._id.toHexString();
      const current = merged.get(key);
      const score = 1 / (60 + index + 1);
      if (current === undefined) {
        merged.set(key, { candidate, score });
      } else {
        current.score += score;
        if (candidate.vectorScore !== undefined) {
          current.candidate.vectorScore = Math.max(current.candidate.vectorScore ?? 0, candidate.vectorScore);
        }
        if (candidate.textScore !== undefined) {
          current.candidate.textScore = Math.max(current.candidate.textScore ?? 0, candidate.textScore);
        }
      }
    });
  }
  return [...merged.values()]
    .sort((left, right) => right.score - left.score)
    .map(({ candidate }) => candidate);
}

function uniqueCandidates(candidates: readonly SearchCandidate[]): SearchCandidate[] {
  const unique = new Map<string, SearchCandidate>();
  for (const candidate of candidates) {
    unique.set(candidate._id.toHexString(), candidate);
  }
  return [...unique.values()];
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
  return uniqueCandidates(candidates).filter(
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
    chunkIndex: candidate.chunkIndex,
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
    chunkIndex: candidate.chunkIndex,
    pageNumber: candidate.pageNumber,
    ...(candidate.vectorScore === undefined ? {} : { vectorScore: candidate.vectorScore }),
    ...(candidate.textScore === undefined ? {} : { textScore: candidate.textScore }),
    rrfScore: candidate.rrfScore,
  };
}

function createEmptyTrace(
  latencyMs: number,
  detectedIntent: RetrievalTrace["detectedIntent"],
  rewrittenQuery: string,
): RetrievalTrace {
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
    detectedIntent,
    rewrittenQuery,
    carriedForwardChunksCount: 0,
    totalChunksAnalyzed: 0,
    candidates: [],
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

function toCandidateTrace(
  candidate: SearchCandidate & { rrfScore: number },
  index: number,
): RetrievalTrace["candidates"][number] {
  return {
    candidateNumber: index + 1,
    chunkId: candidate._id.toHexString(),
    documentId: candidate.documentId.toHexString(),
    filename: candidate.filename,
    versionNumber: candidate.versionNumber,
    chunkIndex: candidate.chunkIndex,
    pageNumber: candidate.pageNumber,
    contentType: candidate.contentType,
    content: candidate.content,
    ...(candidate.vectorScore === undefined ? {} : { vectorScore: candidate.vectorScore }),
    ...(candidate.textScore === undefined ? {} : { textScore: candidate.textScore }),
    rrfScore: candidate.rrfScore,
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
