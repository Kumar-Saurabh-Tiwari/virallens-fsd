import type { ChunkContentType } from "../../models/documentChunk.js";

export interface RankedCitation {
  number: number;
  chunkId: string;
  documentId: string;
  filename: string;
  versionNumber: number;
  pageNumber: number;
  chunkIndex: number;
  contentType: ChunkContentType;
  quote: string;
}

export interface UsedCitationsResult {
  content: string;
  citations: RankedCitation[];
}

export function filterUsedCitations(
  content: string,
  candidates: readonly RankedCitation[],
): UsedCitationsResult {
  const candidatesByNumber = new Map(candidates.map((candidate) => [candidate.number, candidate]));
  const citationNumberBySection = new Map<string, number>();
  const citationByNumber = new Map<number, RankedCitation>();
  const replacementByOriginalNumber = new Map<number, number>();

  for (const match of content.matchAll(/\[(\d+)\]/g)) {
    const originalNumber = Number(match[1]);
    const candidate = candidatesByNumber.get(originalNumber);
    if (candidate === undefined) {
      continue;
    }

    const sectionKey = JSON.stringify([
      candidate.documentId,
      candidate.pageNumber,
      candidate.chunkIndex,
    ]);
    let citationNumber = citationNumberBySection.get(sectionKey);
    if (citationNumber === undefined) {
      citationNumber = citationNumberBySection.size + 1;
      citationNumberBySection.set(sectionKey, citationNumber);
      citationByNumber.set(citationNumber, { ...candidate, number: citationNumber });
    }
    replacementByOriginalNumber.set(originalNumber, citationNumber);
  }

  const rewrittenContent = content
    .replace(/\[(\d+)\]/g, (_marker, numberText: string) => {
      const citationNumber = replacementByOriginalNumber.get(Number(numberText));
      return citationNumber === undefined ? "" : `[${citationNumber}]`;
    })
    .replace(/[ \t]+([,.;!?])/g, "$1");

  return {
    content: rewrittenContent,
    citations: [...citationByNumber.values()],
  };
}
