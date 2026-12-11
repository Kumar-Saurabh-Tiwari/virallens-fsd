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

export type PreferredTheme = "cream" | "dark";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: string;
  organization: string;
  bio: string;
  preferredTheme: PreferredTheme;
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
  groupId: string;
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
  totalChunkCount?: number;
}

export interface ChatCitation {
  number: number;
  chunkId: string;
  documentId: string;
  filename: string;
  versionNumber: number;
  pageNumber: number;
  chunkIndex: number;
  contentType: "text" | "table";
  quote: string;
  sourceDeleted?: boolean;
  sourceUnavailable?: boolean;
}

export interface ReaderSection {
  sectionId: string;
  chunkIndex: number;
  pageNumber: number;
  content: string;
  contentType: "text" | "table";
  sectionHeading?: string;
  tableIndex?: number;
}

export interface VersionMetadata {
  documentId: string;
  versionNumber: number;
  filename: string;
  createdAt: string;
  pageCount: number;
}

export interface ComparedSection {
  pageNumber: number;
  contentType: "text" | "table";
  text: string;
  sectionHeading?: string;
}

export interface VersionComparison {
  activeVersion: VersionMetadata;
  previousVersion: VersionMetadata | null;
  addedSections: ComparedSection[];
  removedSections: ComparedSection[];
  omittedSections: { added: number; removed: number };
  changeSummary: string;
}

export interface PipelineActivity {
  state: "idle" | "retrieving" | "generating" | "complete" | "error";
  detail: string;
  queryUnderstanding?: RetrievalUnderstanding;
}

export interface RetrievalUnderstanding {
  detectedIntent:
    | "overview_or_explain_doc"
    | "follow_up_elaboration"
    | "multi_part_analysis"
    | "specific_lookup";
  rewrittenQuery: string;
  carriedForwardChunksCount: number;
  totalChunksAnalyzed: number;
  candidates: RetrievalCandidate[];
}

export interface RetrievalCandidate {
  candidateNumber: number;
  chunkId: string;
  documentId: string;
  filename: string;
  versionNumber: number;
  chunkIndex: number;
  pageNumber: number;
  contentType: "text" | "table";
  content: string;
  vectorScore?: number;
  textScore?: number;
  rrfScore: number;
}
