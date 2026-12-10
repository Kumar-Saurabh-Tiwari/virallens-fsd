import assert from "node:assert/strict";
import test from "node:test";
import { compareVersionSections } from "./versionComparison.js";

test("compares prose sections and table rows while ignoring formatting and duplicate headers", () => {
  const result = compareVersionSections(
    [
      { pageNumber: 1, contentType: "text", content: "Payment is due within 30 days." },
      {
        pageNumber: 2,
        contentType: "table",
        content: "| Item | Amount |\n| --- | --- |\n| Renewal | $120 |",
      },
    ],
    [
      { pageNumber: 1, contentType: "text", content: "Payment is due within 15 days." },
      {
        pageNumber: 2,
        contentType: "table",
        content: "| Item|Amount|\n| --- | --- |\n| Renewal|$100|",
      },
    ],
  );

  assert.deepEqual(result.addedSections.map((section) => section.text), [
    "Payment is due within 30 days.",
    "| Renewal | $120 |",
  ]);
  assert.deepEqual(result.removedSections.map((section) => section.text), [
    "Payment is due within 15 days.",
    "| Renewal|$100|",
  ]);
  assert.deepEqual(result.omittedSections, { added: 0, removed: 0 });
});

test("limits returned sections and reports how many changes were omitted", () => {
  const result = compareVersionSections(
    Array.from({ length: 101 }, (_, index) => ({
      pageNumber: 1,
      contentType: "text" as const,
      content: `New clause ${index}.`,
    })),
    [],
  );

  assert.equal(result.addedSections.length, 100);
  assert.equal(result.omittedSections.added, 1);
});
