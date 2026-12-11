import type { Types } from "mongoose";
import type { ChunkContentType } from "../../models/documentChunk.js";
import type {
  ActiveDocumentOverview,
  ConversationEntry,
  RetrievalIntent,
} from "./queryPlanning.js";

export interface SearchCandidate {
  _id: Types.ObjectId;
  documentId: Types.ObjectId;
  userId: Types.ObjectId;
  isActiveVersion: boolean;
  filename: string;
  versionNumber: number;
  chunkIndex: number;
  pageNumber: number;
  content: string;
  contentType: ChunkContentType;
  sectionHeading?: string;
  vectorScore?: number;
  textScore?: number;
}

export interface FusedChunk extends SearchCandidate {
  rrfScore: number;
}

export interface ChunkScoreTrace {
  chunkId: string;
  documentId: string;
  filename: string;
  versionNumber: number;
  chunkIndex: number;
  pageNumber: number;
  vectorScore?: number;
  textScore?: number;
  rrfScore: number;
}

export interface RetrievalCandidateTrace extends ChunkScoreTrace {
  candidateNumber: number;
  contentType: ChunkContentType;
  content: string;
}

export interface RetrievalTrace {
  latencyMs: number;
  embeddingLatencyMs: number;
  vectorLatencyMs: number;
  keywordLatencyMs: number;
  vectorCandidateCount: number;
  keywordCandidateCount: number;
  uniqueCandidateDocumentCount: number;
  liveDocumentCount: number;
  consistencyGuardDiscardedChunkCount: number;
  textSearchFallback: boolean;
  detectedIntent: RetrievalIntent;
  rewrittenQuery: string;
  carriedForwardChunksCount: number;
  totalChunksAnalyzed: number;
  candidates: RetrievalCandidateTrace[];
  vectorScores: ChunkScoreTrace[];
  keywordScores: ChunkScoreTrace[];
  fusedScores: ChunkScoreTrace[];
  confidence: {
    vectorThreshold: number;
    weakTextThreshold: number;
    topVectorScore: number | null;
    topTextScore: number | null;
    abstained: boolean;
  };
}

export interface RetrievalResult {
  chunks: FusedChunk[];
  abstained: boolean;
  trace: RetrievalTrace;
}

export interface RetrieveChunksOptions {
  userId: Types.ObjectId;
  query: string;
  documentIds?: Types.ObjectId[];
  conversationHistory: ConversationEntry[];
  activeDocuments: ActiveDocumentOverview[];
  carriedForwardChunkIds?: Types.ObjectId[];
}
