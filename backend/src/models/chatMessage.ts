import { model, Schema, Types, type HydratedDocument } from "mongoose";

export type ChatMessageRole = "user" | "assistant";

export interface ChatCitation {
  number?: number;
  chunkId: Types.ObjectId;
  documentId: Types.ObjectId;
  filename: string;
  versionNumber?: number;
  pageNumber: number;
  chunkIndex?: number;
  contentType?: "text" | "table";
  quote: string;
}

export interface ChatMessageRecord {
  sessionId: Types.ObjectId;
  userId: Types.ObjectId;
  role: ChatMessageRole;
  content: string;
  citations: ChatCitation[];
  retrievalTrace: unknown;
  abstained: boolean;
  createdAt: Date;
}

export type ChatMessageDocument = HydratedDocument<ChatMessageRecord>;

const citationSchema = new Schema<ChatCitation>(
  {
    number: { type: Number, min: 1 },
    chunkId: { type: Schema.Types.ObjectId, ref: "DocumentChunk", required: true },
    documentId: { type: Schema.Types.ObjectId, ref: "Document", required: true },
    filename: { type: String, required: true },
    versionNumber: { type: Number, min: 1 },
    pageNumber: { type: Number, required: true, min: 1 },
    chunkIndex: { type: Number, min: 0 },
    contentType: { type: String, enum: ["text", "table"] },
    quote: { type: String, required: true },
  },
  { _id: false },
);

const chatMessageSchema = new Schema<ChatMessageRecord>({
  sessionId: { type: Schema.Types.ObjectId, ref: "ChatSession", required: true, index: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  role: { type: String, enum: ["user", "assistant"], required: true },
  content: { type: String, required: true },
  citations: { type: [citationSchema], default: [] },
  retrievalTrace: { type: Schema.Types.Mixed, default: null },
  abstained: { type: Boolean, default: false, required: true },
  createdAt: { type: Date, default: Date.now, immutable: true },
});

chatMessageSchema.index({ userId: 1, sessionId: 1, createdAt: 1 });

export const ChatMessage = model<ChatMessageRecord>("ChatMessage", chatMessageSchema);
