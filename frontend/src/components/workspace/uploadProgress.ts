import type { DocumentStatus } from "./types";

export function estimateUploadSeconds(fileSizeBytes: number): number {
  const safeFileSizeBytes = Number.isFinite(fileSizeBytes) ? Math.max(0, fileSizeBytes) : 0;
  const sizeInMegabytes = safeFileSizeBytes / (1024 * 1024);
  return Math.min(60, Math.max(15, Math.round(15 + (sizeInMegabytes - 1.5) * 1.8)));
}

export function getProgressRange(status: DocumentStatus): readonly [number, number] {
  switch (status) {
    case "uploading":
      return [0, 25];
    case "parsing_tables":
      return [25, 50];
    case "chunking":
      return [50, 75];
    case "embedding":
      return [75, 92];
    case "briefing":
      return [92, 99];
    case "ready":
      return [100, 100];
    case "failed":
      return [0, 0];
  }
}
