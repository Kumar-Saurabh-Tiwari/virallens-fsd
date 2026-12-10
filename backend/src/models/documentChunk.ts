import { model, Schema, Types, type HydratedDocument } from "mongoose";

export type ChunkContentType = "text" | "table";

export interface DocumentChunkRecord {
  documentId: Types.ObjectId;
  groupId: Types.ObjectId;
  userId: Types.ObjectId;
  isActiveVersion: boolean;
  filename: string;
  versionNumber: number;
  chunkIndex: number;
  pageNumber: number;
  content: string;
  contentType: ChunkContentType;
  tableIndex?: number;
  sectionHeading?: string;
  tokenCount: number;
  embedding: number[];
}

export type DocumentChunkDocument = HydratedDocument<DocumentChunkRecord>;

const documentChunkSchema = new Schema<DocumentChunkRecord>(
  {
    documentId: { type: Schema.Types.ObjectId, ref: "Document", required: true, index: true },
    groupId: { type: Schema.Types.ObjectId, ref: "DocumentGroup", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    isActiveVersion: { type: Boolean, default: true, required: true, index: true },
    filename: { type: String, required: true },
    versionNumber: { type: Number, required: true, min: 1 },
    chunkIndex: { type: Number, required: true, min: 0 },
    pageNumber: { type: Number, required: true, min: 1 },
    content: { type: String, required: true },
    contentType: { type: String, enum: ["text", "table"], required: true },
    tableIndex: { type: Number, min: 0 },
    sectionHeading: { type: String },
    tokenCount: { type: Number, required: true, min: 0 },
    embedding: { type: [Number], required: true },
  },
  { collection: "documentchunks" },
);

documentChunkSchema.index({ userId: 1, documentId: 1, isActiveVersion: 1, chunkIndex: 1 });

export const DocumentChunk = model<DocumentChunkRecord>("DocumentChunk", documentChunkSchema);
