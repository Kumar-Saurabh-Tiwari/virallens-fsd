// Runtime validation coverage for upload scan progression estimates.
import { describe, expect, it } from "vitest";
import { estimateUploadSeconds, getProgressRange } from "./uploadProgress";

describe("upload scan progress", () => {
  it("maps each processing stage to its promised progress interval", () => {
    expect([
      getProgressRange("uploading"),
      getProgressRange("parsing_tables"),
      getProgressRange("chunking"),
      getProgressRange("embedding"),
      getProgressRange("briefing"),
      getProgressRange("ready"),
    ]).toEqual([[0, 25], [25, 50], [50, 75], [75, 92], [92, 99], [100, 100]]);
  });

  it("estimates about 15 seconds for small files and 30 seconds for a larger PDF", () => {
    expect(estimateUploadSeconds(1024 * 1024)).toBe(15);
    expect(estimateUploadSeconds(10 * 1024 * 1024)).toBe(30);
  });

  it("caps large-file estimates and treats invalid sizes as small", () => {
    expect(estimateUploadSeconds(100 * 1024 * 1024)).toBe(60);
    expect(estimateUploadSeconds(Number.NaN)).toBe(15);
  });
});
