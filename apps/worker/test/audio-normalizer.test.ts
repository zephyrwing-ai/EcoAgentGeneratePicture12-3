import { describe, expect, it } from "vitest";
import { FfmpegAudioNormalizer } from "../src/audio-normalizer.js";

function wavFixture(): Buffer {
  const buffer = Buffer.alloc(44 + 16_000 * 2);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(buffer.byteLength - 8, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(16_000, 24);
  buffer.writeUInt32LE(32_000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(16_000 * 2, 40);
  return buffer;
}

describe("FFmpeg audio normalizer", () => {
  it("converts WAV to mono 16 kHz OGG Opus", async () => {
    const normalized = await new FfmpegAudioNormalizer().normalize(
      wavFixture(),
      "audio/wav"
    );

    expect(normalized.mimeType).toBe("audio/ogg");
    expect(normalized.data.subarray(0, 4).toString("ascii")).toBe("OggS");
    expect(normalized.durationMs).toBeGreaterThan(0);
  }, 20_000);
});
