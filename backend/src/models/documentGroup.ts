import { model, Schema, Types, type HydratedDocument } from "mongoose";

export interface DocumentGroupRecord {
  userId: Types.ObjectId;
  title: string;
  canonicalKey: string;
  createdAt: Date;
}

export type DocumentGroupDocument = HydratedDocument<DocumentGroupRecord>;

export function normalizeCanonicalKey(filename: string): string {
  const filenameWithoutExtension = filename.trim().replace(/\.[^.]+$/, "");
  return filenameWithoutExtension
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

const documentGroupSchema = new Schema<DocumentGroupRecord>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  title: { type: String, required: true, trim: true },
  canonicalKey: {
    type: String,
    required: true,
    trim: true,
    set: normalizeCanonicalKey,
  },
  createdAt: { type: Date, default: Date.now, immutable: true },
});

documentGroupSchema.index({ userId: 1, canonicalKey: 1 }, { unique: true });

export const DocumentGroup = model<DocumentGroupRecord>("DocumentGroup", documentGroupSchema);
