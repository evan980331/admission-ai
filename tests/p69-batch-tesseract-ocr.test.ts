import { describe, expect, it } from "vitest";
import {
  assertEngineSucceeded,
  assertRunDirectoryState,
  ocrOutputMatchesRun,
  parseTsvToWinRtFormat,
} from "../scripts/p69-batch-tesseract-ocr";

describe("P6.10 Tesseract output integrity", () => {
  it("retains low-confidence words and their coordinates for review", () => {
    const tsv = [
      "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
      "5\t1\t1\t1\t2\t1\t80\t40\t12\t10\t18\t低信心",
      "5\t1\t1\t1\t2\t2\t20\t40\t15\t10\t92\t校系",
      "5\t1\t1\t1\t1\t1\t20\t10\t15\t10\t75\t表頭",
    ].join("\n");

    expect(parseTsvToWinRtFormat(tsv)).toEqual([
      {
        pageNum: 1,
        text: "表頭",
        words: [{ text: "表頭", x: 20, y: 10, w: 15, h: 10, confidence: 75 }],
      },
      {
        pageNum: 1,
        text: "校系低信心",
        words: [
          { text: "校系", x: 20, y: 40, w: 15, h: 10, confidence: 92 },
          { text: "低信心", x: 80, y: 40, w: 12, h: 10, confidence: 18 },
        ],
      },
    ]);
  });

  it("sorts multi-page TSV by page_num first, then by y", () => {
    const tsv = [
      "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
      "5\t1\t1\t1\t2\t1\t80\t40\t12\t10\t18\t低信心",
      "5\t2\t1\t1\t1\t1\t20\t10\t15\t10\t75\t表頭",
    ].join("\n");

    expect(parseTsvToWinRtFormat(tsv)).toEqual([
      {
        pageNum: 1,
        text: "低信心",
        words: [{ text: "低信心", x: 80, y: 40, w: 12, h: 10, confidence: 18 }],
      },
      {
        pageNum: 2,
        text: "表頭",
        words: [{ text: "表頭", x: 20, y: 10, w: 15, h: 10, confidence: 75 }],
      },
    ]);
  });

  it("rejects resume outputs with changed input hashes or engine settings", () => {
    const output = {
      meta: {
        input_sha256: "image-sha",
        configurationSha256: "config-sha",
      },
    };

    expect(ocrOutputMatchesRun(output, "image-sha", "config-sha")).toBe(true);
    expect(ocrOutputMatchesRun(output, "different-image", "config-sha")).toBe(false);
    expect(ocrOutputMatchesRun(output, "image-sha", "different-config")).toBe(false);
    expect(ocrOutputMatchesRun({
      meta: { input_sha256: "image-sha", configuration_sha256: "config-sha" },
    }, "image-sha", "config-sha")).toBe(true);
    expect(ocrOutputMatchesRun({ meta: null }, "image-sha", "config-sha")).toBe(false);
    expect(ocrOutputMatchesRun(null, "image-sha", "config-sha")).toBe(false);
  });

  it("requires explicit resume for an existing output directory", () => {
    expect(() => assertRunDirectoryState("run-a", true, false)).toThrow("already exists");
    expect(() => assertRunDirectoryState("run-a", false, true)).toThrow("missing run directory");
    expect(() => assertRunDirectoryState("run-a", false, false)).not.toThrow();
    expect(() => assertRunDirectoryState("run-a", true, true)).not.toThrow();
  });

  it("surfaces OCR engine startup and non-zero exit failures", () => {
    expect(() => assertEngineSucceeded({ status: 0 })).not.toThrow();
    expect(() => assertEngineSucceeded({ status: null, error: new Error("missing executable") }))
      .toThrow("missing executable");
    expect(() => assertEngineSucceeded({ status: 2, stderr: "traineddata missing" }))
      .toThrow("status 2: traineddata missing");
  });
});
