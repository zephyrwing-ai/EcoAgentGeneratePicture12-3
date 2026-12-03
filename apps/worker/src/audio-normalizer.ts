import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type NormalizedAudio = {
  data: Buffer;
  mimeType: "audio/ogg";
  extension: "ogg";
  durationMs: number;
};

export interface AudioNormalizer {
  normalize(input: Buffer, mimeType: string): Promise<NormalizedAudio>;
}

export class AudioNormalizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AudioNormalizationError";
  }
}

function extensionForMimeType(mimeType: string): string {
  switch (mimeType) {
    case "audio/mpeg":
      return "mp3";
    case "audio/mp4":
      return "m4a";
    case "audio/webm":
      return "webm";
    case "audio/aac":
      return "aac";
    case "audio/ogg":
    case "audio/opus":
      return "ogg";
    default:
      return "wav";
  }
}

export class FfmpegAudioNormalizer implements AudioNormalizer {
  async normalize(input: Buffer, mimeType: string): Promise<NormalizedAudio> {
    const directory = await mkdtemp(join(tmpdir(), "eco-voice-"));
    const inputPath = join(directory, `input.${extensionForMimeType(mimeType)}`);
    const outputPath = join(directory, "normalized.ogg");

    try {
      await writeFile(inputPath, input);
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-loglevel",
          "error",
          "-i",
          inputPath,
          "-vn",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-c:a",
          "libopus",
          "-b:a",
          "24k",
          "-f",
          "ogg",
          outputPath
        ],
        {
          timeout: 60_000,
          maxBuffer: 1024 * 1024
        }
      );
      const data = await readFile(outputPath);
      const probe = await execFileAsync(
        "ffprobe",
        [
          "-v",
          "error",
          "-show_entries",
          "format=duration",
          "-of",
          "json",
          outputPath
        ],
        {
          timeout: 15_000,
          maxBuffer: 1024 * 1024
        }
      );
      const parsed = JSON.parse(probe.stdout) as {
        format?: { duration?: string };
      };
      const durationSeconds = Number(parsed.format?.duration);

      if (data.byteLength === 0) {
        throw new AudioNormalizationError("音频规范化后为空");
      }

      return {
        data,
        mimeType: "audio/ogg",
        extension: "ogg",
        durationMs: Number.isFinite(durationSeconds)
          ? Math.max(0, Math.round(durationSeconds * 1_000))
          : 0
      };
    } catch (error) {
      if (error instanceof AudioNormalizationError) {
        throw error;
      }
      throw new AudioNormalizationError("音频规范化失败");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
