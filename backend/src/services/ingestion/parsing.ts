import { isTag, type Element } from "domhandler";
import { DomUtils, parseDocument as parseHtmlDocument } from "htmlparser2";
import mammoth from "mammoth";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { splitPlainTextIntoBlocks } from "./chunking.js";
import type { ParsedBlock, ParsedDocument } from "./types.js";

interface PdfTextItem {
  str: string;
  transform: number[];
}

interface PositionedText extends PdfTextItem {
  x: number;
  y: number;
}

interface PdfLine {
  y: number;
  items: PositionedText[];
  text: string;
}

export async function parseDocument(buffer: Buffer, extension: string): Promise<ParsedDocument> {
  if (extension === ".pdf") {
    return parsePdf(buffer);
  }
  if (extension === ".docx") {
    return parseDocx(buffer);
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  return { blocks: splitPlainTextIntoBlocks(text, 1), pageCount: 1 };
}

export function extractTableHeaders(blocks: readonly ParsedBlock[]): string[] {
  const headers = new Set<string>();
  for (const block of blocks) {
    if (block.contentType !== "table") {
      continue;
    }
    const rows = block.content.split(/\r?\n/).map((row) => row.trim()).filter(Boolean);
    const separatorIndex = rows.findIndex(isTableSeparatorRow);
    if (separatorIndex > 0) {
      const header = rows.slice(0, separatorIndex).join("\n");
      if (header.length > 0) {
        headers.add(header);
      }
    }
  }
  return [...headers];
}

async function parsePdf(buffer: Buffer): Promise<ParsedDocument> {
  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;
  const pageCount = pdf.numPages;
  const blocks: ParsedBlock[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const items = textContent.items.flatMap((item) => {
        if (!isPdfTextItem(item) || item.str.trim().length === 0) {
          return [];
        }
        const x = item.transform[4] ?? 0;
        const y = item.transform[5] ?? 0;
        return [{ ...item, x, y }];
      });
      blocks.push(...parsePdfPage(items, pageNumber));
      page.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }

  return { blocks, pageCount };
}

function parsePdfPage(items: readonly PositionedText[], pageNumber: number): ParsedBlock[] {
  const lines = groupPdfLines(items);
  const blocks: ParsedBlock[] = [];
  let proseLines: string[] = [];

  function flushProse(): void {
    const prose = proseLines.join("\n").trim();
    if (prose.length > 0) {
      blocks.push({ pageNumber, content: prose, contentType: "text" });
    }
    proseLines = [];
  }

  for (let cursor = 0; cursor < lines.length;) {
    const run = findPdfTableRun(lines, cursor);
    if (run.length >= 2) {
      flushProse();
      const rows = run.map((line) => formatPdfRow(line.items));
      const columnCount = Math.max(...run.map((line) => line.items.length));
      const separator = `| ${Array.from({ length: columnCount }, () => "---").join(" | ")} |`;
      blocks.push({
        pageNumber,
        content: [rows[0] ?? "", separator, ...rows.slice(1)].join("\n"),
        contentType: "table",
      });
      cursor += run.length;
      continue;
    }

    const line = lines[cursor];
    if (line !== undefined && line.text.trim().length > 0) {
      proseLines.push(line.text);
    }
    cursor += 1;
  }

  flushProse();
  return blocks;
}

function groupPdfLines(items: readonly PositionedText[]): PdfLine[] {
  const ordered = [...items].sort((left, right) => right.y - left.y || left.x - right.x);
  const lines: PdfLine[] = [];

  for (const item of ordered) {
    let line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= 3);
    if (line === undefined) {
      line = { y: item.y, items: [], text: "" };
      lines.push(line);
    }
    line.items.push(item);
  }

  return lines
    .map((line) => {
      line.items.sort((left, right) => left.x - right.x);
      line.text = line.items.map((item) => item.str.trim()).filter(Boolean).join(" ");
      return line;
    })
    .filter((line) => line.text.length > 0)
    .sort((left, right) => right.y - left.y);
}

function findPdfTableRun(lines: readonly PdfLine[], start: number): PdfLine[] {
  const first = lines[start];
  if (first === undefined || first.items.length < 2) {
    return [];
  }

  const run = [first];
  for (let cursor = start + 1; cursor < lines.length; cursor += 1) {
    const previous = lines[cursor - 1];
    const current = lines[cursor];
    if (previous === undefined || current === undefined || previous.y - current.y > 36) {
      break;
    }
    if (current.items.length !== first.items.length || !alignedColumns(first.items, current.items)) {
      break;
    }
    run.push(current);
  }
  return run.length >= 2 ? run : [];
}

function alignedColumns(left: readonly PositionedText[], right: readonly PositionedText[]): boolean {
  return left.every((item, index) => {
    const other = right[index];
    return other !== undefined && Math.abs(item.x - other.x) <= Math.max(12, Math.abs(item.x) * 0.025);
  });
}

function formatPdfRow(items: readonly PositionedText[]): string {
  const cells = items.map((item) => escapeMarkdownCell(item.str.trim()));
  return `| ${cells.join(" | ")} |`;
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/g, "\\|");
}

function isTableSeparatorRow(row: string): boolean {
  return /^\s*\|?[\s:|-]+\|?\s*$/.test(row) && row.includes("-");
}

async function parseDocx(buffer: Buffer): Promise<ParsedDocument> {
  const result = await mammoth.convertToHtml({ buffer });
  const root = parseHtmlDocument(result.value);
  const blocks: ParsedBlock[] = [];

  for (const element of root.children) {
    if (!isTag(element)) {
      continue;
    }
    const tagName = element.name.toLowerCase();
    if (tagName === "table") {
      const rows = DomUtils.findAll((node) => node.name === "tr", element)
        .map((row) =>
          row.children
            .filter(isTableCell)
            .map((cell) => escapeMarkdownCell(DomUtils.textContent(cell).replace(/\s+/g, " ").trim())),
        )
        .filter((cells) => cells.length > 0);

      if (rows.length > 0) {
        const separator = `| ${Array.from({ length: rows[0]?.length ?? 0 }, () => "---").join(" | ")} |`;
        blocks.push({
          pageNumber: 1,
          content: [formatHtmlRow(rows[0] ?? []), separator, ...rows.slice(1).map(formatHtmlRow)].join("\n"),
          contentType: "table",
        });
      }
      continue;
    }

    const text = DomUtils.textContent(element).replace(/\s+/g, " ").trim();
    if (text.length === 0) {
      continue;
    }
    const heading = /^h[1-6]$/.test(tagName) ? text : undefined;
    blocks.push({
      pageNumber: 1,
      content: text,
      contentType: "text",
      ...(heading === undefined ? {} : { sectionHeading: heading }),
    });
  }

  return { blocks, pageCount: 1 };
}

function isTableCell(element: Element | import("domhandler").ChildNode): element is Element {
  return isTag(element) && (element.name === "th" || element.name === "td");
}

function formatHtmlRow(cells: readonly string[]): string {
  return `| ${cells.join(" | ")} |`;
}

function isPdfTextItem(value: unknown): value is PdfTextItem {
  if (typeof value !== "object" || value === null || !("str" in value) || !("transform" in value)) {
    return false;
  }
  return (
    typeof value.str === "string" &&
    Array.isArray(value.transform) &&
    value.transform.every((coordinate: unknown) => typeof coordinate === "number")
  );
}
