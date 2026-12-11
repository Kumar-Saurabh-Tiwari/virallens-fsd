import assert from "node:assert/strict";
import test from "node:test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { createRefinedDocumentPdf, sanitizePdfText } from "./refinedPdf.js";
import type { RefinedPdfChunk, RefinedPdfDocument } from "./refinedPdf.js";

async function renderPdf(
  document: RefinedPdfDocument,
  chunks: readonly RefinedPdfChunk[],
): Promise<Buffer> {
  const pdf = createRefinedDocumentPdf(document, chunks);
  const output: Buffer[] = [];
  pdf.end();
  for await (const chunk of pdf) output.push(Buffer.from(chunk));
  return Buffer.concat(output);
}

async function readPdf(bytes: Buffer): Promise<{
  pages: string[];
  bounds: Array<{ x: number; right: number; baseline: number; top: number }>;
}> {
  const loadingTask = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });
  const parsed = await loadingTask.promise;
  const pages: string[] = [];
  const bounds: Array<{ x: number; right: number; baseline: number; top: number }> = [];
  for (let pageNumber = 1; pageNumber <= parsed.numPages; pageNumber += 1) {
    const page = await parsed.getPage(pageNumber);
    const content = await page.getTextContent();
    const text: string[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      text.push(item.str);
      bounds.push({
        x: item.transform[4] ?? 0,
        right: (item.transform[4] ?? 0) + item.width,
        baseline: item.transform[5] ?? 0,
        top: (item.transform[5] ?? 0) + item.height,
      });
    }
    pages.push(text.join(" "));
  }
  await loadingTask.destroy();
  return { pages, bounds };
}

const sampleDocument: RefinedPdfDocument = {
  originalFilename: "Service-Agreement.pdf",
  versionNumber: 2,
  isActiveVersion: true,
  pageCount: 4,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  brief: {
    tldr: "A sample agreement with key terms.",
    documentType: "Service Contract",
    keyMetrics: [{ label: "Initial term", value: "12 months" }],
    keyEntities: ["Northwind Services"],
  },
  securityFlags: [],
};

test("sanitizes extracted text to readable WinAnsi-safe content", () => {
  const result = sanitizePdfText(
    "full\uE000stack full?stack evaluation.\uE00101 evaluation.?01\u00a0A\u200bB\u00adC — “ready”… 😀",
  );
  assert.equal(result, 'full stack full stack evaluation. 01 evaluation. 01 A BC - "ready"...');
  assert.doesNotMatch(result, /[\u200b\uE000-\uF8FF\u{1F600}-\u{1F64F}]/u);
});

test("exports multi-page reports with unclipped text and running page counts", async () => {
  const chunks: RefinedPdfChunk[] = [
    {
      chunkIndex: 0,
      pageNumber: 1,
      contentType: "table",
      sectionHeading: "Commercial Terms",
      content: "| Item | Value |\n| --- | --- |\n| Initial term | 12 months |",
    },
    ...Array.from({ length: 60 }, (_, index) => ({
      chunkIndex: index + 1,
      pageNumber: 2,
      contentType: "text" as const,
      sectionHeading: "Commercial Terms",
      content: `Clause ${index + 1}: ${"The service provider shall maintain the agreed standards. ".repeat(8)}`,
    })),
  ];
  const output = await renderPdf(sampleDocument, chunks);
  assert.ok(output.toString("latin1").startsWith("%PDF-"));

  const parsed = await readPdf(output);
  assert.ok(parsed.pages.length > 1);
  assert.ok(parsed.pages[0]?.includes("DOCULENS"));
  assert.ok(parsed.pages[0]?.includes("VERIFIED CLEAN"));
  parsed.pages.forEach((text, index) => {
    assert.ok(
      text.includes(`Page ${index + 1} of ${parsed.pages.length}`),
      `page ${index + 1} footer missing from: ${text}`,
    );
  });
  for (const bound of parsed.bounds) {
    assert.ok(bound.x >= 47, `text begins outside the left margin at ${bound.x}`);
    assert.ok(bound.right <= 565, `text exceeds the right margin at ${bound.right}`);
    assert.ok(bound.baseline >= 20, `text falls below the page footer at ${bound.baseline}`);
    assert.ok(bound.top <= 782, `text exceeds the page top at ${bound.top}`);
  }
});

test("formats the display title, preserves the source filename, and deduplicates adjacent table headers", async () => {
  const output = await renderPdf(
    {
      ...sampleDocument,
      originalFilename: "PRD_Full_Stack_Training.pdf",
      brief: {
        ...sampleDocument.brief!,
        tldr: "full\uE000stack guidance for evaluation.\uE00101.",
        keyMetrics: [{ label: "Café\u00a0readiness", value: "98% “complete”" }],
        keyEntities: ["Acme\u200bLabs", "Northwind Services"],
      },
    },
    [
      {
        chunkIndex: 0,
        pageNumber: 1,
        contentType: "table",
        sectionHeading: "Evaluation",
        content: "| Column A | Column B |\n| --- | --- |\n| First | Full-stack |",
      },
      {
        chunkIndex: 1,
        pageNumber: 2,
        contentType: "table",
        sectionHeading: "Evaluation",
        content: "| Column A | Column B |\n| --- | --- |\n| Second | Verified |",
      },
    ],
  );
  const parsed = await readPdf(output);
  const text = parsed.pages.join(" ");
  assert.match(text, /PRD Full Stack Training/);
  assert.match(text, /SOURCE FILE PRD_Full_Stack_Training\.pdf/);
  assert.match(text, /full stack guidance for evaluation\. 01/);
  assert.match(text, /Café readiness/);
  assert.match(text, /Acme Labs/);
  assert.equal(text.match(/Column A/g)?.length, 1);
  assert.doesNotMatch(text, /[?]/);
});

test("paginates oversized metrics, entities, and table rows within page bounds", async () => {
  const longValue = "ServiceLevel measurement ".repeat(280);
  const output = await renderPdf(
    {
      ...sampleDocument,
      brief: {
        ...sampleDocument.brief!,
        keyMetrics: [{ label: "Extended metric", value: longValue }],
        keyEntities: [longValue],
      },
    },
    [{
      chunkIndex: 0,
      pageNumber: 1,
      contentType: "table",
      sectionHeading: "Long Values",
      content: `| Field | Detail |\n| --- | --- |\n| Service | ${longValue} |`,
    }],
  );
  const parsed = await readPdf(output);
  assert.ok(parsed.pages.length > 1);
  parsed.pages.forEach((text, index) => {
    assert.ok(text.includes(`Page ${index + 1} of ${parsed.pages.length}`));
  });
  for (const bound of parsed.bounds) {
    assert.ok(bound.x >= 47 && bound.right <= 565);
    assert.ok(bound.baseline >= 20 && bound.top <= 782);
  }
});
