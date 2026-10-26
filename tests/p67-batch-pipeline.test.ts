import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readPngDimensions } from "../scripts/p67-batch-pipeline";

const temporaryPaths: string[] = [];

afterEach(() => {
  for (const filePath of temporaryPaths.splice(0)) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
});

describe("P6.7 PNG dimension recovery", () => {
  it("reads dimensions directly from the PNG header when source metadata omits them", () => {
    const filePath = path.join(os.tmpdir(), `p67-dimensions-${Date.now()}.png`);
    const header = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header, 0);
    header.write("IHDR", 12, "ascii");
    header.writeUInt32BE(2828, 16);
    header.writeUInt32BE(1800, 20);
    fs.writeFileSync(filePath, header);
    temporaryPaths.push(filePath);

    expect(readPngDimensions(filePath)).toEqual({ width: 2828, height: 1800 });
  });

  it("rejects corrupt or non-PNG inputs explicitly", () => {
    const filePath = path.join(os.tmpdir(), `p67-invalid-${Date.now()}.png`);
    fs.writeFileSync(filePath, Buffer.from("not a png"));
    temporaryPaths.push(filePath);

    expect(() => readPngDimensions(filePath)).toThrow("Invalid PNG header");
  });
});
