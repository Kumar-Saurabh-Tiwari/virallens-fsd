import assert from "node:assert/strict";
import test from "node:test";
import { createRefinedDocumentPdf } from "./refinedPdf.js";

test("generates a multi-page refined PDF with structured table content", async () => {
  const pdf = createRefinedDocumentPdf(
    {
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
    },
    [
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
    ],
  );
  const output: Buffer[] = [];
  pdf.end();
  for await (const chunk of pdf) output.push(Buffer.from(chunk));

  const bytes = Buffer.concat(output);
  const rawPdf = bytes.toString("latin1");
  assert.ok(rawPdf.startsWith("%PDF-"));
  assert.ok((rawPdf.match(/\/Type \/Page\b/g) ?? []).length > 1);
});
