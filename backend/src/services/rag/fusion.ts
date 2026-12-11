import type { FusedChunk, SearchCandidate } from "./types.js";

export const VECTOR_CONFIDENCE_THRESHOLD = 0.65;
export const WEAK_TEXT_SCORE_THRESHOLD = 0.2;
const rrfConstant = 60;

interface RankedEntry {
  candidate: SearchCandidate;
  vectorScore?: number;
  textScore?: number;
  rrfScore: number;
}

export function fuseRankedCandidates(
  vectorCandidates: readonly SearchCandidate[],
  keywordCandidates: readonly SearchCandidate[],
  limit = 6,
  carriedCandidates: readonly SearchCandidate[] = [],
): FusedChunk[] {
  const fused = new Map<string, RankedEntry>();

  vectorCandidates.forEach((candidate, index) => {
    const key = candidate._id.toHexString();
    const entry = getOrCreate(fused, key, candidate);
    if (typeof candidate.vectorScore === "number") {
      entry.vectorScore = candidate.vectorScore;
    }
    entry.rrfScore += 1 / (rrfConstant + index + 1);
  });

  keywordCandidates.forEach((candidate, index) => {
    const key = candidate._id.toHexString();
    const entry = getOrCreate(fused, key, candidate);
    if (typeof candidate.textScore === "number") {
      entry.textScore = candidate.textScore;
    }
    entry.rrfScore += 1 / (rrfConstant + index + 1);
  });

  carriedCandidates.forEach((candidate, index) => {
    const key = candidate._id.toHexString();
    const entry = getOrCreate(fused, key, candidate);
    entry.rrfScore += 1 / (rrfConstant + index + 1);
  });

  return [...fused.values()]
    .map(({ candidate, vectorScore, textScore, rrfScore }) => ({
      ...candidate,
      ...(vectorScore === undefined ? {} : { vectorScore }),
      ...(textScore === undefined ? {} : { textScore }),
      rrfScore,
    }))
    .sort((left, right) => right.rrfScore - left.rrfScore)
    .slice(0, limit);
}

export function shouldAbstain(chunks: readonly FusedChunk[]): boolean {
  const top = chunks[0];
  if (top === undefined) {
    return true;
  }
  const vectorScore = top.vectorScore ?? 0;
  const textScore = top.textScore;
  return vectorScore < VECTOR_CONFIDENCE_THRESHOLD &&
    (textScore === undefined || textScore < WEAK_TEXT_SCORE_THRESHOLD);
}

function getOrCreate(
  fused: Map<string, RankedEntry>,
  key: string,
  candidate: SearchCandidate,
): RankedEntry {
  const existing = fused.get(key);
  if (existing !== undefined) {
    return existing;
  }
  const created: RankedEntry = { candidate, rrfScore: 0 };
  fused.set(key, created);
  return created;
}
