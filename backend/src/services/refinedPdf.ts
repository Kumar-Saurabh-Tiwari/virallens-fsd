import PDFDocument from "pdfkit";

const MARGIN = 48;
const FOOTER_CLEARANCE = 64;

const colors = {
  accent: "#B84A27",
  cream: "#FAF6EE",
  canvas: "#FAF7F2",
  charcoal: "#1C1917",
  espresso: "#1A1612",
  ink: "#14110F",
  body: "#29241F",
  muted: "#6B635A",
  border: "#E2D9C8",
  white: "#FFFFFF",
  green: "#ECFDF5",
  greenInk: "#065F46",
  amber: "#FFFBEB",
  amberInk: "#92400E",
} as const;

const unsupportedCharacters =
  /[^\x20-\x7e\u00a0-\u00ff\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178\n\t]/gu;

export interface RefinedPdfDocument {
  originalFilename: string;
  versionNumber: number;
  isActiveVersion: boolean;
  pageCount: number;
  createdAt: Date;
  brief?: {
    tldr: string;
    documentType: string;
    keyMetrics: Array<{ label: string; value: string }>;
    keyEntities: string[];
  };
  securityFlags: string[];
}

export interface RefinedPdfChunk {
  chunkIndex: number;
  pageNumber: number;
  content: string;
  contentType: "text" | "table";
  sectionHeading?: string;
}

interface TableData {
  header: string[];
  rows: string[][];
  columnCount: number;
  headerSignature: string;
}

interface MetricCardFragment {
  label: string;
  value: string;
  labelHeight: number;
  height: number;
}

export function sanitizePdfText(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000\ufeff\u2060]/g, " ")
    .replace(/\u00ad/g, "")
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, "\"")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u2122/g, "(TM)")
    .replace(/[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu, " ")
    .replace(/([\p{L}\d])\?(?=[\p{L}\d])/gu, "$1 ")
    .replace(/\.\?(?=\d)/g, ". ")
    .replace(/([\p{L}])(?=\d+(?:\.\d+)*(?=[\p{L}]|\s|$))/gu, "$1 ")
    .replace(/(^|[^\d.])(\d+(?:\.\d+)*)(?=[\p{L}])/gu, "$1$2 ")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
    .replace(unsupportedCharacters, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

function displayTitle(filename: string): string {
  const withoutExtension = filename.replace(/\.[^.]+$/, "");
  return sanitizePdfText(withoutExtension.replace(/_+/g, " ").replace(/\s+/g, " ")) || "Untitled document";
}

function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|")
    .map((cell) => sanitizePdfText(cell.trim()));
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function parseTable(lines: readonly string[]): TableData | undefined {
  const sourceLines = lines.filter((line) => line.trim().length > 0);
  const sourceRows = sourceLines.map(splitTableRow);
  if (sourceRows.length === 0) return undefined;

  const separatorIndex = sourceLines.findIndex(isTableSeparator);
  const headerIndex = separatorIndex > 0 ? separatorIndex - 1 : 0;
  const header = sourceRows[headerIndex] ?? [];
  const headerSignature = header.map((cell) => cell.toLocaleLowerCase()).join("\u001f");
  const rows = sourceRows.filter((row, index) => {
    if (index <= headerIndex || isTableSeparator(sourceLines[index] ?? "")) return false;
    if (!sameCells(row, header)) return true;
    return !sourceRows[index + 1] || !isTableSeparator(sourceLines[index + 1] ?? "");
  });
  return {
    header,
    rows,
    columnCount: Math.max(1, ...sourceRows.map((row) => row.length)),
    headerSignature,
  };
}

function sameCells(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((cell, index) => cell === right[index]);
}

export function createRefinedDocumentPdf(
  document: RefinedPdfDocument,
  chunks: readonly RefinedPdfChunk[],
): InstanceType<typeof PDFDocument> {
  const pdf = new PDFDocument({
    size: "LETTER",
    margins: { top: MARGIN, right: MARGIN, bottom: FOOTER_CLEARANCE, left: MARGIN },
    bufferPages: true,
  });
  const pageWidth = pdf.page.width;
  const pageHeight = pdf.page.height;
  const CONTENT_WIDTH = pageWidth - MARGIN * 2;
  const contentBottom = (): number => pdf.page.height - FOOTER_CLEARANCE;
  pdf.on("pageAdded", () => {
    pdf.x = MARGIN;
  });

  const writeText = (
    value: string,
    x: number,
    y: number,
    width: number,
    options: {
      align?: "left" | "center" | "right" | "justify";
      characterSpacing?: number;
      lineGap?: number;
      paragraphGap?: number;
      indent?: number;
      lineBreak?: boolean;
    } = {},
  ): void => {
    pdf.x = x;
    pdf.text(sanitizePdfText(value), x, y, { width, ...options });
  };

  const measureText = (
    value: string,
    width: number,
    font: "Helvetica" | "Helvetica-Bold",
    fontSize: number,
    lineGap = 0,
  ): number => {
    pdf.font(font).fontSize(fontSize);
    return pdf.heightOfString(sanitizePdfText(value), { width, lineGap });
  };

  const measureWidth = (
    value: string,
    font: "Helvetica" | "Helvetica-Bold",
    fontSize: number,
  ): number => {
    pdf.font(font).fontSize(fontSize);
    return pdf.widthOfString(sanitizePdfText(value));
  };

  const splitTextByHeight = (
    value: string,
    width: number,
    font: "Helvetica" | "Helvetica-Bold",
    fontSize: number,
    maxHeight: number,
    lineGap = 0,
  ): string[] => {
    const words = sanitizePdfText(value).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [""];
    const parts: string[] = [];
    let current = "";
    for (const word of words) {
      const candidate = current.length === 0 ? word : `${current} ${word}`;
      if (measureText(candidate, width, font, fontSize, lineGap) <= maxHeight) {
        current = candidate;
        continue;
      }
      if (current.length > 0) {
        parts.push(current);
        current = "";
      }
      if (measureText(word, width, font, fontSize, lineGap) <= maxHeight) {
        current = word;
        continue;
      }
      let segment = "";
      for (const character of word) {
        const next = segment + character;
        if (segment.length > 0 && measureText(next, width, font, fontSize, lineGap) > maxHeight) {
          parts.push(segment);
          segment = character;
        } else {
          segment = next;
        }
      }
      current = segment;
    }
    if (current.length > 0) parts.push(current);
    return parts.length > 0 ? parts : [""];
  };

  const ensureSpace = (requiredHeight: number): void => {
    if (pdf.y + requiredHeight > contentBottom()) {
      pdf.addPage();
      pdf.x = MARGIN;
    }
  };

  const drawSectionHeading = (heading: string, followingHeight = 24): void => {
    const cleanHeading = sanitizePdfText(heading);
    const height = measureText(cleanHeading, CONTENT_WIDTH, "Helvetica-Bold", 13);
    ensureSpace(height + 18 + followingHeight);
    const y = pdf.y;
    pdf.font("Helvetica-Bold").fontSize(13).fillColor(colors.ink);
    writeText(cleanHeading, MARGIN, y, CONTENT_WIDTH);
    const ruleY = y + height + 6;
    pdf.save();
    pdf.strokeColor(colors.border).lineWidth(0.7).moveTo(MARGIN, ruleY)
      .lineTo(MARGIN + CONTENT_WIDTH, ruleY).stroke();
    pdf.restore();
    pdf.y = ruleY + 10;
    pdf.x = MARGIN;
  };

  const drawParagraph = (value: string, fontSize = 9.5, gapAfter = 8): void => {
    const cleanValue = sanitizePdfText(value);
    if (cleanValue.length === 0) return;
    const height = measureText(cleanValue, CONTENT_WIDTH, "Helvetica", fontSize, 4);
    ensureSpace(Math.min(height + gapAfter, pageHeight - MARGIN - FOOTER_CLEARANCE));
    const y = pdf.y;
    pdf.font("Helvetica").fontSize(fontSize).fillColor(colors.body);
    writeText(cleanValue, MARGIN, y, CONTENT_WIDTH, { lineGap: 4 });
    pdf.y += gapAfter;
    pdf.x = MARGIN;
  };

  const drawBullet = (marker: string, value: string): void => {
    const textWidth = CONTENT_WIDTH - 18;
    const height = measureText(value, textWidth, "Helvetica", 9.5, 4);
    ensureSpace(Math.min(height + 8, pageHeight - MARGIN - FOOTER_CLEARANCE));
    const y = pdf.y;
    pdf.font("Helvetica-Bold").fontSize(9.5).fillColor(colors.accent);
    writeText(marker, MARGIN + 1, y, 12);
    pdf.font("Helvetica").fontSize(9.5).fillColor(colors.body);
    writeText(value, MARGIN + 18, y, textWidth, { lineGap: 4 });
    pdf.y += 8;
    pdf.x = MARGIN;
  };

  const drawNarrative = (content: string): void => {
    const lines = sanitizePdfText(content).split("\n");
    let paragraphLines: string[] = [];
    const flushParagraph = (): void => {
      if (paragraphLines.length > 0) {
        drawParagraph(paragraphLines.join(" "));
        paragraphLines = [];
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.length === 0) {
        flushParagraph();
        continue;
      }
      const bullet = line.match(/^([-*]|\d+[.)])\s+(.+)$/);
      if (bullet !== null) {
        flushParagraph();
        drawBullet(bullet[1] ?? "-", bullet[2] ?? "");
        continue;
      }
      paragraphLines.push(line);
    }
    flushParagraph();
  };

  const drawTable = (lines: readonly string[], suppressInitialHeader: boolean): string | undefined => {
    const table = parseTable(lines);
    if (table === undefined) return undefined;
    const columnWidth = CONTENT_WIDTH / table.columnCount;
    const padding = 6;
    const cellWidth = Math.max(18, columnWidth - padding * 2);
    const bottom = contentBottom();
    const rowHeightFor = (cells: readonly string[], isHeader: boolean): number => {
      const font = isHeader ? "Helvetica-Bold" : "Helvetica";
      const fontSize = isHeader ? 8.5 : 8.25;
      const heights = Array.from({ length: table.columnCount }, (_, index) =>
        measureText(cells[index] ?? "", cellWidth, font, fontSize, 2),
      );
      return Math.max(24, ...heights.map((height) => height + 2 * padding));
    };

    const drawRow = (cells: readonly string[], height: number, isHeader: boolean, stripe: boolean): void => {
      const top = pdf.y;
      for (let index = 0; index < table.columnCount; index += 1) {
        const x = MARGIN + index * columnWidth;
        const fill = isHeader ? colors.charcoal : stripe ? colors.canvas : colors.white;
        pdf.save();
        pdf.rect(x, top, columnWidth, height).fillAndStroke(fill, colors.border);
        pdf.font(isHeader ? "Helvetica-Bold" : "Helvetica")
          .fontSize(isHeader ? 8.5 : 8.25)
          .fillColor(isHeader ? colors.white : colors.body);
        writeText(cells[index] ?? "", x + padding, top + padding, cellWidth, { lineGap: 2 });
        pdf.restore();
      }
      pdf.y = top + height;
      pdf.x = MARGIN;
    };

    const headerHeight = rowHeightFor(table.header, true);
    const maxRowHeight = Math.max(24, bottom - MARGIN - (suppressInitialHeader ? 0 : headerHeight) - 6);
    const splitCell = (value: string): string[] => {
      const words = sanitizePdfText(value).split(/\s+/).filter(Boolean);
      if (words.length === 0) return [""];
      const fragments: string[] = [];
      let current = "";
      const pushLongWord = (word: string): void => {
        let part = "";
        for (const character of word) {
          const next = part + character;
          if (part.length > 0 && measureText(next, cellWidth, "Helvetica", 8.25, 2) > maxRowHeight - 2 * padding) {
            fragments.push(part);
            part = character;
          } else {
            part = next;
          }
        }
        current = part;
      };
      for (const word of words) {
        const candidate = current.length === 0 ? word : `${current} ${word}`;
        if (measureText(candidate, cellWidth, "Helvetica", 8.25, 2) <= maxRowHeight - 2 * padding) {
          current = candidate;
        } else {
          if (current.length > 0) fragments.push(current);
          current = "";
          pushLongWord(word);
        }
      }
      if (current.length > 0) fragments.push(current);
      return fragments.length > 0 ? fragments : [""];
    };
    const rowFragments = (row: readonly string[]): string[][] => {
      const cells = Array.from({ length: table.columnCount }, (_, index) => row[index] ?? "");
      const split = cells.map(splitCell);
      const fragmentCount = Math.max(1, ...split.map((cell) => cell.length));
      return Array.from({ length: fragmentCount }, (_, fragmentIndex) =>
        split.map((cell) => cell[fragmentIndex] ?? ""),
      );
    };
    const drawHeader = (): void => {
      ensureSpace(headerHeight);
      drawRow(table.header, headerHeight, true, false);
    };

    const dataFragments = table.rows.flatMap((row, rowIndex) =>
      rowFragments(row).map((fragment) => ({ fragment, rowIndex })),
    );
    const firstDataHeight = dataFragments.length > 0
      ? rowHeightFor(dataFragments[0]?.fragment ?? [], false)
      : 0;
    ensureSpace((suppressInitialHeader ? 0 : headerHeight) + firstDataHeight);
    if (!suppressInitialHeader) drawHeader();

    for (const { fragment, rowIndex } of dataFragments) {
      const height = rowHeightFor(fragment, false);
      const previousPageCount = pdf.bufferedPageRange().count;
      ensureSpace(height);
      if (pdf.bufferedPageRange().count !== previousPageCount) drawHeader();
      drawRow(fragment, height, false, rowIndex % 2 === 0);
    }
    pdf.y += 10;
    pdf.x = MARGIN;
    return table.headerSignature;
  };

  const rawTitle = displayTitle(document.originalFilename);
  const brief = document.brief;
  const safeFlags = document.securityFlags
    .map((flag) => sanitizePdfText(flag).replace(/\s+/g, " ").trim().slice(0, 180))
    .filter((flag) => flag.length > 0);
  const generatedAt = new Date().toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  const titleY = 76;
  const titleHeight = measureText(rawTitle, CONTENT_WIDTH, "Helvetica-Bold", 20, 1);
  const typeText = sanitizePdfText(brief?.documentType ?? "Document analysis");
  const typeY = titleY + titleHeight + 5;
  const typeHeight = measureText(typeText, CONTENT_WIDTH, "Helvetica", 10);
  const sourceText = `SOURCE FILE  ${document.originalFilename}`;
  const sourceY = typeY + typeHeight + 7;
  const sourceHeight = measureText(sourceText, CONTENT_WIDTH, "Helvetica", 8.5);
  const metadataY = sourceY + sourceHeight + 11;
  const metadata = [
    { label: "SOURCE PAGES", value: String(document.pageCount) },
    { label: "CHUNKS ANALYZED", value: String(chunks.length) },
    { label: "INTEGRITY", value: safeFlags.length === 0 ? "VERIFIED CLEAN" : "REVIEW REQUIRED" },
    { label: "EXPORTED", value: generatedAt },
  ];
  const metadataColumnWidth = CONTENT_WIDTH / metadata.length;
  const metadataValueHeight = Math.max(
    ...metadata.map(({ value }) => measureText(value, metadataColumnWidth - 14, "Helvetica-Bold", 8.5)),
  );
  const metadataHeight = Math.max(42, metadataValueHeight + 24);
  const headerBottom = metadataY + metadataHeight + 17;

  pdf.save();
  pdf.rect(0, 0, pageWidth, 4).fill(colors.accent);
  pdf.rect(0, 4, pageWidth, headerBottom - 4).fill(colors.cream);
  pdf.restore();

  pdf.save();
  pdf.roundedRect(MARGIN, 22, 34, 34, 8).fill(colors.espresso);
  pdf.strokeColor("#D96B43").lineWidth(1.7).ellipse(MARGIN + 17, 39, 9, 9).stroke();
  pdf.strokeColor(colors.cream).lineWidth(1.1).ellipse(MARGIN + 17, 39, 4, 4).stroke();
  pdf.strokeColor("#D96B43").lineWidth(1.2)
    .moveTo(MARGIN + 23, 33).lineTo(MARGIN + 28, 28).stroke();
  pdf.restore();
  pdf.font("Helvetica-Bold").fontSize(11).fillColor(colors.espresso);
  writeText("DOCULENS", MARGIN + 44, 24, 145);
  pdf.font("Helvetica-Bold").fontSize(6.5).fillColor(colors.muted);
  writeText("REFINED DOCUMENT INTELLIGENCE", MARGIN + 44, 40, 210);

  const versionBadgeWidth = 116;
  const versionBadgeX = MARGIN + CONTENT_WIDTH - versionBadgeWidth;
  pdf.roundedRect(versionBadgeX, 26, versionBadgeWidth, 23, 7).fill(colors.espresso);
  pdf.font("Helvetica-Bold").fontSize(8).fillColor("#FFFDF9");
  writeText(
    `v${document.versionNumber}  •  ${document.isActiveVersion ? "ACTIVE" : "ARCHIVED"}`,
    versionBadgeX + 6,
    33,
    versionBadgeWidth - 12,
    { align: "center", lineBreak: false },
  );

  pdf.font("Helvetica-Bold").fontSize(20).fillColor(colors.ink);
  writeText(rawTitle, MARGIN, titleY, CONTENT_WIDTH, { lineGap: 1 });
  pdf.font("Helvetica").fontSize(10).fillColor(colors.muted);
  writeText(typeText, MARGIN, typeY, CONTENT_WIDTH);
  pdf.font("Helvetica").fontSize(8.5).fillColor(colors.muted);
  writeText(sourceText, MARGIN, sourceY, CONTENT_WIDTH);

  metadata.forEach(({ label, value }, index) => {
    const x = MARGIN + index * metadataColumnWidth;
    pdf.save();
    pdf.roundedRect(x + 2, metadataY, metadataColumnWidth - 5, metadataHeight, 5)
      .fillAndStroke("#FFFDF9", colors.border);
    pdf.restore();
    pdf.font("Helvetica-Bold").fontSize(6.6).fillColor(colors.muted);
    writeText(label, x + 9, metadataY + 8, metadataColumnWidth - 18, { characterSpacing: 0.35 });
    pdf.font("Helvetica-Bold").fontSize(8.5).fillColor(colors.ink);
    writeText(value, x + 9, metadataY + 21, metadataColumnWidth - 18);
  });

  pdf.y = headerBottom + 18;
  pdf.x = MARGIN;

  const securityText = safeFlags.length === 0
    ? "VERIFIED CLEAN - No prompt-injection or integrity flags detected"
    : `REVIEW REQUIRED - ${safeFlags.join("  •  ")}`;
  const securityFill = safeFlags.length === 0 ? colors.green : colors.amber;
  const securityInk = safeFlags.length === 0 ? colors.greenInk : colors.amberInk;
  const securityHeight = Math.max(34, measureText(securityText, CONTENT_WIDTH - 36, "Helvetica-Bold", 8.5, 2) + 16);
  ensureSpace(securityHeight + 18);
  const securityY = pdf.y;
  pdf.save();
  pdf.roundedRect(MARGIN, securityY, CONTENT_WIDTH, securityHeight, 8).fill(securityFill);
  pdf.roundedRect(MARGIN, securityY, 4, securityHeight, 2).fill(safeFlags.length === 0 ? colors.greenInk : colors.amberInk);
  pdf.restore();
  pdf.font("Helvetica-Bold").fontSize(8.5).fillColor(securityInk);
  writeText(securityText, MARGIN + 14, securityY + 9, CONTENT_WIDTH - 28, { lineGap: 2 });
  pdf.y = securityY + securityHeight + 15;
  pdf.x = MARGIN;

  const summary = sanitizePdfText(brief?.tldr ?? "No executive brief is available for this document.");
  const summaryHeight = measureText(summary, CONTENT_WIDTH, "Helvetica", 10, 4);
  drawSectionHeading("Executive Brief", Math.min(summaryHeight, 80));
  pdf.font("Helvetica").fontSize(10).fillColor(colors.body);
  writeText(summary, MARGIN, pdf.y, CONTENT_WIDTH, { lineGap: 4 });
  pdf.y += 10;
  pdf.x = MARGIN;

  const metrics = brief?.keyMetrics ?? [];
  const cardGap = 14;
  const cardWidth = (CONTENT_WIDTH - cardGap) / 2;
  const maxMetricHeight = pageHeight - MARGIN - FOOTER_CLEARANCE - 32;
  const metricTextMaxHeight = (maxMetricHeight - 24) / 2;
  const metricCards: MetricCardFragment[][] = metrics.map((metric) => {
    const labels = splitTextByHeight(metric.label, cardWidth - 20, "Helvetica-Bold", 8, metricTextMaxHeight);
    const values = splitTextByHeight(metric.value, cardWidth - 20, "Helvetica-Bold", 10, metricTextMaxHeight);
    const fragmentCount = Math.max(labels.length, values.length);
    return Array.from({ length: fragmentCount }, (_, index) => {
      const label = labels[index] ?? "";
      const value = values[index] ?? "";
      const labelHeight = measureText(label, cardWidth - 20, "Helvetica-Bold", 8);
      const valueHeight = measureText(value, cardWidth - 20, "Helvetica-Bold", 10);
      return { label, value, labelHeight, height: Math.max(54, labelHeight + valueHeight + 24) };
    });
  });
  const firstMetricHeight = metricCards.length > 0
    ? Math.max(...metricCards.slice(0, 2).map((parts) => parts[0]?.height ?? 54))
    : 25;
  drawSectionHeading("Key Metrics", Math.min(firstMetricHeight, pageHeight - MARGIN - FOOTER_CLEARANCE));
  if (metrics.length === 0) {
    drawParagraph("No key metrics identified.", 9, 8);
  }
  for (let index = 0; index < metrics.length; index += 2) {
    const pairParts = metricCards.slice(index, index + 2);
    const fragmentCount = Math.max(1, ...pairParts.map((parts) => parts.length));
    for (let fragmentIndex = 0; fragmentIndex < fragmentCount; fragmentIndex += 1) {
      const pair = pairParts.map((parts) => parts[fragmentIndex]).filter(
        (part): part is MetricCardFragment => part !== undefined,
      );
      const rowHeight = Math.max(54, ...pair.map((part) => part.height));
      ensureSpace(rowHeight + 6);
      const top = pdf.y;
      pair.forEach((part, pairIndex) => {
        const x = MARGIN + pairIndex * (cardWidth + cardGap);
        pdf.x = MARGIN;
        pdf.save();
        pdf.roundedRect(x, top, cardWidth, rowHeight, 7).fillAndStroke(colors.canvas, colors.border);
        pdf.restore();
        pdf.font("Helvetica-Bold").fontSize(8).fillColor(colors.muted);
        writeText(part.label, x + 10, top + 9, cardWidth - 20);
        pdf.font("Helvetica-Bold").fontSize(10).fillColor(colors.ink);
        writeText(part.value, x + 10, top + 11 + part.labelHeight, cardWidth - 20);
      });
      pdf.y = top + rowHeight + 6;
      pdf.x = MARGIN;
    }
  }

  const maxEntityTextHeight = pageHeight - MARGIN - FOOTER_CLEARANCE - 48;
  const entities = (brief?.keyEntities ?? [])
    .map(sanitizePdfText)
    .filter((entity) => entity.length > 0)
    .flatMap((entity) => splitTextByHeight(entity, CONTENT_WIDTH - 16, "Helvetica", 8.5, maxEntityTextHeight));
  drawSectionHeading("Key Entities", 28);
  if (entities.length === 0) {
    drawParagraph("No key entities identified.", 9, 8);
  } else {
    const pills = entities.map((entity) => {
      const textWidth = Math.min(CONTENT_WIDTH - 16, measureWidth(entity, "Helvetica", 8.5));
      const width = Math.min(CONTENT_WIDTH, Math.max(36, textWidth + 16));
      const height = Math.max(22, measureText(entity, width - 16, "Helvetica", 8.5) + 10);
      return { entity, width, height };
    });
    const rows: Array<typeof pills> = [];
    let row: typeof pills = [];
    let rowWidth = 0;
    for (const pill of pills) {
      const nextWidth = rowWidth + (row.length === 0 ? 0 : 7) + pill.width;
      if (row.length > 0 && nextWidth > CONTENT_WIDTH) {
        rows.push(row);
        row = [];
        rowWidth = 0;
      }
      rowWidth += (row.length === 0 ? 0 : 7) + pill.width;
      row.push(pill);
    }
    if (row.length > 0) rows.push(row);

    for (const pillRow of rows) {
      const rowHeight = Math.max(22, ...pillRow.map((pill) => pill.height));
      ensureSpace(rowHeight + 4);
      let pillX = MARGIN;
      const pillY = pdf.y;
      for (const { entity, width, height } of pillRow) {
        pdf.save();
        pdf.roundedRect(pillX, pillY, width, height, 7).fillAndStroke("#F3ECE0", colors.border);
        pdf.restore();
        pdf.font("Helvetica").fontSize(8.5).fillColor(colors.body);
        writeText(entity, pillX + 8, pillY + 5, width - 16, { lineGap: 1 });
        pillX += width + 7;
      }
      pdf.y = pillY + rowHeight + 6;
      pdf.x = MARGIN;
    }
  }

  drawSectionHeading("Structured Content", 24);
  let previousHeading = "";
  let previousWasTable = false;
  let previousTableHeaderSignature: string | undefined;
  for (const chunk of chunks) {
    const heading = sanitizePdfText(chunk.sectionHeading ?? "").trim();
    if (heading.length > 0 && heading !== previousHeading) {
      const headingHeight = measureText(heading, CONTENT_WIDTH, "Helvetica-Bold", 10.5);
      ensureSpace(headingHeight + 18 + 24);
      const headingY = pdf.y;
      pdf.font("Helvetica-Bold").fontSize(10.5).fillColor(colors.ink);
      writeText(heading, MARGIN, headingY, CONTENT_WIDTH);
      const ruleY = headingY + headingHeight + 4;
      pdf.save();
      pdf.strokeColor(colors.border).lineWidth(0.5).moveTo(MARGIN, ruleY)
        .lineTo(MARGIN + CONTENT_WIDTH, ruleY).stroke();
      pdf.restore();
      pdf.y = ruleY + 8;
      pdf.x = MARGIN;
      previousHeading = heading;
    }

    if (chunk.contentType === "table") {
      const parsed = parseTable(chunk.content.split(/\r?\n/));
      if (parsed !== undefined) {
        const suppressHeader = previousWasTable && previousTableHeaderSignature === parsed.headerSignature;
        previousTableHeaderSignature = drawTable(chunk.content.split(/\r?\n/), suppressHeader);
      }
      previousWasTable = true;
      continue;
    }

    previousWasTable = false;
    previousTableHeaderSignature = undefined;
    drawNarrative(chunk.content);
  }

  const pageRange = pdf.bufferedPageRange();
  const totalPages = pageRange.count;
  const savedX = pdf.x;
  const savedY = pdf.y;
  for (let pageIndex = pageRange.start; pageIndex < pageRange.start + pageRange.count; pageIndex += 1) {
    pdf.switchToPage(pageIndex);
    if (pageIndex > 0) {
      pdf.font("Helvetica-Bold").fontSize(7.5).fillColor(colors.muted);
      writeText(`DOCULENS  •  ${rawTitle}`, MARGIN, 19, CONTENT_WIDTH - 76, { lineBreak: false });
      pdf.font("Helvetica-Bold").fontSize(8).fillColor(colors.ink);
      writeText(`v${document.versionNumber}`, MARGIN + CONTENT_WIDTH - 68, 19, 68, { align: "right", lineBreak: false });
      pdf.save();
      pdf.strokeColor(colors.border).lineWidth(0.6).moveTo(MARGIN, 36)
        .lineTo(MARGIN + CONTENT_WIDTH, 36).stroke();
      pdf.restore();
    }

    const footerRuleY = pageHeight - 44;
    pdf.save();
    pdf.strokeColor(colors.border).lineWidth(0.6).moveTo(MARGIN, footerRuleY)
      .lineTo(MARGIN + CONTENT_WIDTH, footerRuleY).stroke();
    pdf.restore();
    const previousBottomMargin = pdf.page.margins.bottom;
    pdf.page.margins.bottom = 24;
    pdf.font("Helvetica").fontSize(7.5).fillColor(colors.muted);
    writeText("DocuLens Grounded Intelligence  •  hello@skumar.space", MARGIN, pageHeight - 37, CONTENT_WIDTH - 108, {
      lineBreak: false,
    });
    pdf.font("Helvetica").fontSize(7.5).fillColor(colors.muted);
    writeText(`Page ${pageIndex + 1} of ${totalPages}`, MARGIN + CONTENT_WIDTH - 104, pageHeight - 37, 104, {
      align: "right",
      lineBreak: false,
    });
    pdf.page.margins.bottom = previousBottomMargin;
    pdf.x = savedX;
    pdf.y = savedY;
  }

  return pdf;
}
