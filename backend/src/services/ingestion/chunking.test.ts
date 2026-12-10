import assert from "node:assert/strict";
import test from "node:test";
import { chunkBlocks, splitPlainTextIntoBlocks } from "./chunking.js";
import { parseDocument } from "./parsing.js";

test("chunks long prose within the target size and carries overlap", () => {
  const prose = Array.from({ length: 1_200 }, (_, index) => `paragraph-${index} contains useful evidence.`).join(" ");
  const chunks = chunkBlocks([{ pageNumber: 3, content: prose, contentType: "text" }]);

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.tokenCount <= 500));
  assert.ok(chunks.every((chunk) => chunk.pageNumber === 3));
  assert.ok(chunks[0]?.content.slice(-320).startsWith(chunks[1]?.content.slice(0, 280) ?? ""));
});

test("keeps a Markdown table together and excludes its separator from table data", () => {
  const blocks = splitPlainTextIntoBlocks(
    "# Budget\n\n| Item | Amount |\n| --- | ---: |\n| Travel | 120 |\n| Meals | 45 |",
    2,
  );
  const chunks = chunkBlocks(blocks);
  const table = chunks.find((chunk) => chunk.contentType === "table");

  assert.ok(table);
  assert.equal(table.pageNumber, 2);
  assert.match(table.content, /\| Item \| Amount \|/);
  assert.match(table.content, /\| Travel \| 120 \|/);
  assert.match(table.content, /\| Meals \| 45 \|/);
  assert.equal(table.content.includes("| --- | ---: |"), false);
  assert.equal(chunks.find((chunk) => chunk.contentType === "text")?.sectionHeading, "Budget");
});

test("retains the source table index on each generated table chunk", () => {
  const chunks = chunkBlocks([{
    pageNumber: 1,
    content: "| Name | Value |\n| --- | --- |\n| Alpha | 7 |",
    contentType: "table",
    tableIndex: 4,
  }]);

  assert.ok(chunks.length > 0);
  assert.ok(chunks.every((chunk) => chunk.tableIndex === 4));
});

test("splits oversized tables only between complete rows", () => {
  const rows = Array.from({ length: 10 }, (_, index) => `| Row ${index} | ${"cell-data ".repeat(55)}|`);
  const table = ["| Name | Details |", "| --- | --- |", ...rows].join("\n");
  const chunks = chunkBlocks([{ pageNumber: 1, content: table, contentType: "table" }]);

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.contentType === "table"));
  assert.ok(chunks.every((chunk) => chunk.content.startsWith("| Name | Details |\n| --- | --- |")));
  for (const [index, row] of rows.entries()) {
    assert.equal(chunks.filter((chunk) => chunk.content.includes(row)).length, 1, `row ${index} stays intact`);
  }
});

test("parses Markdown files into page-one prose and table blocks", async () => {
  const parsed = await parseDocument(
    Buffer.from("# Summary\n\nA grounded paragraph.\n\n| Name | Value |\n| --- | --- |\n| Alpha | 7 |"),
    ".md",
  );

  assert.equal(parsed.pageCount, 1);
  assert.equal(parsed.blocks[0]?.sectionHeading, "Summary");
  assert.equal(parsed.blocks[0]?.pageNumber, 1);
  const table = parsed.blocks.find((block) => block.contentType === "table");
  assert.ok(table);
  assert.match(table.content, /\| Alpha \| 7 \|/);
});
