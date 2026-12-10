export type DocumentStatus =
  | "uploading"
  | "parsing_tables"
  | "chunking"
  | "embedding"
  | "briefing"
  | "ready"
  | "failed";

export interface UploadJob {
  documentId: string;
  filename: string;
  status: DocumentStatus;
}

export interface BriefMetric {
  label: string;
  value: string;
}

export interface DocumentBrief {
  tldr: string;
  documentType: string;
  keyMetrics: BriefMetric[];
  keyEntities: string[];
  suggestedQuestions: string[];
}

export interface WorkspaceDocument {
  documentId: string;
  groupTitle: string;
  filename: string;
  versionNumber: number;
  versionCount: number;
  status: DocumentStatus;
  brief: DocumentBrief | null;
  securityFlags: string[];
  pageCount: number;
  tableCount: number;
  chunkCount: number;
}
