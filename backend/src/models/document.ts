import { model, Schema, Types, type HydratedDocument } from "mongoose";

export interface DocumentKeyMetric {
  label: string;
  value: string;
}

export interface DocumentBrief {
  tldr: string;
  documentType: string;
  keyMetrics: DocumentKeyMetric[];
  keyEntities: string[];
  suggestedQuestions: string[];
}

export type DocumentStatus =
  | "uploading"
  | "parsing_tables"
  | "chunking"
  | "embedding"
  | "briefing"
  | "ready"
  | "failed";

export interface DocumentRecord {
  groupId: Types.ObjectId;
  userId: Types.ObjectId;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  storagePath: string;
  versionNumber: number;
  isActiveVersion: boolean;
  status: DocumentStatus;
  pipelineRevision: number;
  brief?: DocumentBrief;
  versionDeltaSummary?: string;
  summary: string;
  suggestedQuestions: string[];
  securityFlags: string[];
  pageCount: number;
  createdAt: Date;
}

export type DocumentRecordDocument = HydratedDocument<DocumentRecord>;

const keyMetricSchema = new Schema<DocumentKeyMetric>(
  {
    label: { type: String, required: true, trim: true },
    value: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const documentBriefSchema = new Schema<DocumentBrief>(
  {
    tldr: { type: String, required: true, trim: true },
    documentType: { type: String, required: true, trim: true },
    keyMetrics: { type: [keyMetricSchema], default: [] },
    keyEntities: { type: [String], default: [] },
    suggestedQuestions: { type: [String], required: true },
  },
  { _id: false },
);

const documentSchema = new Schema<DocumentRecord>({
  groupId: { type: Schema.Types.ObjectId, ref: "DocumentGroup", required: true, index: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  originalFilename: { type: String, required: true, trim: true },
  mimeType: { type: String, required: true, trim: true },
  fileSize: { type: Number, required: true, min: 0 },
  storagePath: { type: String, required: true },
  versionNumber: { type: Number, required: true, min: 1 },
  isActiveVersion: { type: Boolean, default: true, required: true },
  status: {
    type: String,
    enum: ["uploading", "parsing_tables", "chunking", "embedding", "briefing", "ready", "failed"],
    default: "uploading",
    required: true,
  },
  pipelineRevision: { type: Number, default: 0, required: true },
  brief: { type: documentBriefSchema, default: undefined },
  versionDeltaSummary: { type: String, default: "" },
  summary: { type: String, default: "" },
  suggestedQuestions: { type: [String], default: [] },
  securityFlags: { type: [String], default: [] },
  pageCount: { type: Number, min: 0, default: 0 },
  createdAt: { type: Date, default: Date.now, immutable: true },
});

documentSchema.index({ userId: 1, groupId: 1, isActiveVersion: 1 });
documentSchema.index({ userId: 1, groupId: 1, versionNumber: 1 });
documentSchema.index({ userId: 1, isActiveVersion: 1, createdAt: -1 });

export const Document = model<DocumentRecord>("Document", documentSchema);
