import type { IngestionChunk, ParsedBlock } from "./types.js";

const approximateCharactersPerToken = 4;
const maxChunkCharacters = 500 * approximateCharactersPerToken;
const overlapCharacters = 80 * approximateCharactersPerToken;
const splitSeparators = ["\n\n", "\n", ". ", "; ", ", ", " "];

export function estimateTokenCount(text: string): number {
  return Math.max(1, Math.ceil(text.length / approximateCharactersPerToken));
}

export function chunkBlocks(blocks: readonly ParsedBlock[]): IngestionChunk[] {
  const chunks: IngestionChunk[] = [];
  let sectionHeading: string | undefined;

  for (const block of blocks) {
    const heading = block.sectionHeading ?? readHeading(block.content);
    if (heading !== undefined) {
      sectionHeading = heading;
    }

    if (block.contentType === "table") {
      for (const content of splitTableAtRowBoundaries(block.content)) {
        chunks.push(toChunk(chunks.length, block, content, sectionHeading));
      }
      continue;
    }

    const prose = block.content.trim();
    if (prose.length === 0) {
      continue;
    }

    for (const piece of combineWithOverlap(splitRecursive(prose, 0, maxChunkCharacters - overlapCharacters))) {
      chunks.push(toChunk(chunks.length, block, piece, sectionHeading));
    }
  }

  return chunks;
}

export function splitPlainTextIntoBlocks(text: string, pageNumber: number): ParsedBlock[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ParsedBlock[] = [];

  for (let cursor = 0; cursor < lines.length;) {
    const line = lines[cursor]?.trim() ?? "";
    if (line.length === 0) {
      cursor += 1;
      continue;
    }

    if (isMarkdownTableStart(lines, cursor)) {
      const tableLines: string[] = [];
      while (cursor < lines.length && isMarkdownTableLine(lines[cursor] ?? "")) {
        const tableLine = (lines[cursor] ?? "").trim();
        if (!isMarkdownSeparatorRow(tableLine)) {
          tableLines.push(tableLine);
        }
        cursor += 1;
      }

      if (tableLines.length > 0) {
        const columns = splitMarkdownRow(tableLines[0] ?? "").length;
        const separator = `| ${Array.from({ length: columns }, () => "---").join(" | ")} |`;
        blocks.push({
          pageNumber,
          content: [formatMarkdownRow(splitMarkdownRow(tableLines[0] ?? "")), separator, ...tableLines.slice(1).map((row) => formatMarkdownRow(splitMarkdownRow(row)))].join("\n"),
          contentType: "table",
        });
      }
      continue;
    }

    const paragraph: string[] = [];
    while (cursor < lines.length) {
      const current = lines[cursor]?.trim() ?? "";
      if (current.length === 0 || isMarkdownTableStart(lines, cursor)) {
        break;
      }
      paragraph.push(current);
      cursor += 1;
    }

    if (paragraph.length > 0) {
      const content = paragraph.join(" ");
      const heading = readHeading(content);
      blocks.push({
        pageNumber,
        content,
        contentType: "text",
        ...(heading === undefined ? {} : { sectionHeading: heading }),
      });
    }
  }

  return blocks;
}

function toChunk(
  chunkIndex: number,
  block: ParsedBlock,
  content: string,
  sectionHeading: string | undefined,
): IngestionChunk {
  return {
    chunkIndex,
    pageNumber: Math.max(1, block.pageNumber),
    content,
    contentType: block.contentType,
    ...(block.tableIndex === undefined ? {} : { tableIndex: block.tableIndex }),
    ...(sectionHeading === undefined ? {} : { sectionHeading }),
    tokenCount: estimateTokenCount(content),
  };
}

function splitRecursive(text: string, separatorIndex: number, targetLength: number): string[] {
  if (text.length <= targetLength) {
    return [text.trim()].filter(Boolean);
  }

  const separator = splitSeparators[separatorIndex];
  if (separator === undefined) {
    return splitLongWordSafe(text, targetLength);
  }

  const segments = splitKeepingSeparator(text, separator);
  if (segments.length <= 1) {
    return splitRecursive(text, separatorIndex + 1, targetLength);
  }

  return segments.flatMap((segment) => splitRecursive(segment, separatorIndex + 1, targetLength));
}

function splitKeepingSeparator(text: string, separator: string): string[] {
  const pieces = text.split(separator);
  if (pieces.length === 1) {
    return pieces;
  }
  return pieces.map((piece, index) => (index < pieces.length - 1 ? `${piece}${separator}` : piece));
}

function splitLongWordSafe(text: string, targetLength: number): string[] {
  const parts: string[] = [];
  const characters = Array.from(text);
  for (let cursor = 0; cursor < characters.length; cursor += targetLength) {
    const piece = characters.slice(cursor, cursor + targetLength).join("").trim();
    if (piece.length > 0) {
      parts.push(piece);
    }
  }
  return parts;
}

function combineWithOverlap(segments: readonly string[]): string[] {
  const chunks: string[] = [];
  let pending = "";

  for (const segment of segments) {
    const candidate = pending.length === 0 ? segment : `${pending}\n${segment}`;
    if (candidate.length <= maxChunkCharacters) {
      pending = candidate;
      continue;
    }

    if (pending.length > 0) {
      chunks.push(pending.trim());
      const overlap = Array.from(pending).slice(-overlapCharacters).join("");
      pending = `${overlap}\n${segment}`.trim();
    } else {
      pending = segment;
    }
  }

  if (pending.trim().length > 0) {
    chunks.push(pending.trim());
  }
  return chunks;
}

function splitTableAtRowBoundaries(table: string): string[] {
  const rows = table
    .split("\n")
    .map((row) => row.trim())
    .filter((row) => row.length > 0);
  if (rows.length <= 2) {
    return rows.length === 0 ? [] : [rows.join("\n")];
  }

  const header = rows[0] ?? "";
  const separator = rows[1] ?? "";
  const dataRows = rows.slice(2);
  const chunks: string[] = [];
  let pending: string[] = [];

  for (const row of dataRows) {
    const candidate = [...pending, row];
    const candidateLength = header.length + separator.length + candidate.join("\n").length + 2;
    if (pending.length > 0 && candidateLength > maxChunkCharacters) {
      chunks.push([header, separator, ...pending].join("\n"));
      pending = [row];
    } else {
      pending = candidate;
    }
  }

  if (pending.length > 0 || chunks.length === 0) {
    chunks.push([header, separator, ...pending].join("\n"));
  }
  return chunks;
}

function isMarkdownTableStart(lines: readonly string[], cursor: number): boolean {
  return (
    cursor + 1 < lines.length &&
    isMarkdownTableLine(lines[cursor] ?? "") &&
    isMarkdownSeparatorRow((lines[cursor + 1] ?? "").trim())
  );
}

function isMarkdownTableLine(line: string): boolean {
  return line.includes("|");
}

function isMarkdownSeparatorRow(line: string): boolean {
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes("-");
}

function splitMarkdownRow(row: string): string[] {
  return row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function formatMarkdownRow(cells: readonly string[]): string {
  return `| ${cells.join(" | ")} |`;
}

function readHeading(text: string): string | undefined {
  const match = /^(#{1,6})\s+(.+)$/.exec(text.trim());
  return match?.[2]?.trim();
}
