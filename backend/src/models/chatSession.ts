import { model, Schema, Types, type HydratedDocument } from "mongoose";

export interface ChatSessionRecord {
  userId: Types.ObjectId;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}

export type ChatSessionDocument = HydratedDocument<ChatSessionRecord>;

const chatSessionSchema = new Schema<ChatSessionRecord>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  title: { type: String, default: "New chat", trim: true },
  createdAt: { type: Date, default: Date.now, immutable: true },
  updatedAt: { type: Date, default: Date.now },
});

chatSessionSchema.index({ userId: 1, updatedAt: -1 });

export const ChatSession = model<ChatSessionRecord>("ChatSession", chatSessionSchema);
