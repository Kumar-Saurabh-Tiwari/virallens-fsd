import type { ChunkContentType } from "../../models/documentChunk.js";

export interface ParsedBlock {
  pageNumber: number;
  content: string;
  contentType: ChunkContentType;
  tableIndex?: number;
  sectionHeading?: string;
}

export interface ParsedDocument {
  blocks: ParsedBlock[];
  pageCount: number;
}

export interface IngestionChunk {
  chunkIndex: number;
  pageNumber: number;
  content: string;
  contentType: ChunkContentType;
  tableIndex?: number;
  sectionHeading?: string;
  tokenCount: number;
}
