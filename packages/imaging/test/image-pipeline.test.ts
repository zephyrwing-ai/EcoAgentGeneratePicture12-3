import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { processImage } from "../src/image-pipeline.js";

async function noisyPng(width: number, height: number): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  let value = 0x12345678;

  for (let index = 0; index < raw.length; index += 1) {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    raw[index] = value & 0xff;
  }

  return sharp(raw, {
    raw: {
      width,
      height,
      channels: 3
    }
  })
    .png()
    .toBuffer();
}

describe("image pipeline", () => {
  it("normalizes orientation and creates a WebP thumbnail", async () => {
    const processed = await processImage(await noisyPng(800, 800));

    expect(processed.width).toBe(800);
    expect(processed.height).toBe(800);
    expect(processed.thumbnail.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(processed.qualityStatus).toBe("passed");
  });

  it("rejects images below the minimum dimension", async () => {
    const processed = await processImage(await noisyPng(200, 200));

    expect(processed.qualityStatus).toBe("replace_required");
    expect(processed.qualityIssues).toContain("too_small");
  });
});
