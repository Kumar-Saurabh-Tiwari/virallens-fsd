import assert from "node:assert/strict";
import test from "node:test";
import { extractTableHeaders, parseDocument } from "./parsing.js";

test("extracts PDF text with page numbers and intact table rows", async () => {
  const parsed = await parseDocument(createTwoPagePdf(), ".pdf");

  assert.equal(parsed.pageCount, 2);
  const table = parsed.blocks.find((block) => block.contentType === "table");
  assert.ok(table);
  assert.equal(table.pageNumber, 1);
  assert.match(table.content, /\| Name \| Value \|/);
  assert.match(table.content, /\| Alpha \| 42 \|/);
  assert.ok(parsed.blocks.some((block) => block.pageNumber === 2 && block.content.includes("Second page")));
});

test("extracts unique Markdown table headers for the document brief", () => {
  const headers = extractTableHeaders([
    { pageNumber: 1, contentType: "text", content: "Opening prose." },
    { pageNumber: 1, contentType: "table", content: "| Date | Amount |\n| --- | --- |\n| June | $25 |" },
    { pageNumber: 2, contentType: "table", content: "| Date | Amount |\n| --- | --- |\n| July | $30 |" },
    { pageNumber: 2, contentType: "table", content: "| Party | Deadline |\n| --- | --- |\n| Vendor | 30 days |" },
  ]);

  assert.deepEqual(headers, ["| Date | Amount |", "| Party | Deadline |"]);
});

function createTwoPagePdf(): Buffer {
  const firstPageText =
    "BT /F1 12 Tf 1 0 0 1 72 700 Tm (Name) Tj 1 0 0 1 220 700 Tm (Value) Tj 1 0 0 1 72 680 Tm (Alpha) Tj 1 0 0 1 220 680 Tm (42) Tj ET";
  const secondPageText = "BT /F1 12 Tf 1 0 0 1 72 700 Tm (Second page) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>",
    `<< /Length ${Buffer.byteLength(firstPageText)} >>\nstream\n${firstPageText}\nendstream`,
    `<< /Length ${Buffer.byteLength(secondPageText)} >>\nstream\n${secondPageText}\nendstream`,
  ];

  let source = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(source));
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(source);
  source += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    source += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  source += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(source);
}
