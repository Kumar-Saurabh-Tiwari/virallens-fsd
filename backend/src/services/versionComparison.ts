import type { ChunkContentType } from "../models/documentChunk.js";

const maximumReturnedSections = 100;

export interface VersionComparisonChunk {
  pageNumber: number;
  content: string;
  contentType: ChunkContentType;
  sectionHeading?: string;
}

export interface ComparedSection {
  pageNumber: number;
  contentType: ChunkContentType;
  text: string;
  sectionHeading?: string;
}

export interface VersionSectionDiff {
  addedSections: ComparedSection[];
  removedSections: ComparedSection[];
  omittedSections: {
    added: number;
    removed: number;
  };
}

export function compareVersionSections(
  activeChunks: readonly VersionComparisonChunk[],
  previousChunks: readonly VersionComparisonChunk[],
): VersionSectionDiff {
  const activeSections = toUniqueSections(activeChunks);
  const previousSections = toUniqueSections(previousChunks);
  const activeKeys = new Set(activeSections.map(getSectionKey));
  const previousKeys = new Set(previousSections.map(getSectionKey));
  const addedSections = activeSections.filter((section) => !previousKeys.has(getSectionKey(section)));
  const removedSections = previousSections.filter((section) => !activeKeys.has(getSectionKey(section)));

  return {
    addedSections: addedSections.slice(0, maximumReturnedSections),
    removedSections: removedSections.slice(0, maximumReturnedSections),
    omittedSections: {
      added: Math.max(0, addedSections.length - maximumReturnedSections),
      removed: Math.max(0, removedSections.length - maximumReturnedSections),
    },
  };
}

function toUniqueSections(chunks: readonly VersionComparisonChunk[]): ComparedSection[] {
  const sections = new Map<string, ComparedSection>();
  for (const chunk of chunks) {
    const texts = chunk.contentType === "table"
      ? getTableRows(chunk.content)
      : [chunk.content.trim()];
    for (const text of texts) {
      if (text.length === 0) {
        continue;
      }
      const section: ComparedSection = {
        pageNumber: chunk.pageNumber,
        contentType: chunk.contentType,
        text,
        ...(chunk.sectionHeading === undefined ? {} : { sectionHeading: chunk.sectionHeading }),
      };
      const key = getSectionKey(section);
      if (!sections.has(key)) {
        sections.set(key, section);
      }
    }
  }
  return [...sections.values()];
}

function getTableRows(table: string): string[] {
  return table
    .split(/\r?\n/)
    .map((row) => row.trim())
    .filter((row) => row.length > 0 && !isTableSeparatorRow(row));
}

function isTableSeparatorRow(row: string): boolean {
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(row) && row.includes("-");
}

function getSectionKey(section: ComparedSection): string {
  const text = section.contentType === "table"
    ? section.text
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim().replace(/\s+/g, " ").toLocaleLowerCase())
      .join("\u001f")
    : section.text.replace(/\s+/g, " ").trim().toLocaleLowerCase();
  return `${section.contentType}\u0000${section.sectionHeading?.trim().toLocaleLowerCase() ?? ""}\u0000${text}`;
}
