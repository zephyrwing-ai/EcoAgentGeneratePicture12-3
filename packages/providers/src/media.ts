import { createHash } from "node:crypto";
import { AdapterProviderError } from "./errors.js";

export type ImageMimeType = "image/png" | "image/jpeg" | "image/webp";
export type AudioMimeType =
  | "audio/wav"
  | "audio/mpeg"
  | "audio/ogg"
  | "audio/opus"
  | "audio/aac"
  | "audio/mp4"
  | "audio/webm";

export const MAX_IMAGE_INPUT_BYTES = 30 * 1024 * 1024;
export const MAX_AUDIO_INPUT_BYTES = 100 * 1024 * 1024;
export const MAX_IMAGE_RESULT_BYTES = 30 * 1024 * 1024;

const mimeAliases: Readonly<Record<string, string>> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/x-mp3": "audio/mpeg",
  "audio/mp3": "audio/mpeg",
  "audio/x-ogg": "audio/ogg",
  "application/ogg": "audio/ogg",
  "audio/x-opus+ogg": "audio/opus",
  "audio/m4a": "audio/mp4",
  "audio/x-m4a": "audio/mp4",
  "audio/x-matroska": "audio/webm"
};

export function normalizeMimeType(value: string): string {
  const normalized = value.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  return mimeAliases[normalized] ?? normalized;
}

export function sha256Hex(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

export function detectMediaMimeType(data: Buffer): string | undefined {
  if (
    data.length >= 8 &&
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47 &&
    data[4] === 0x0d &&
    data[5] === 0x0a &&
    data[6] === 0x1a &&
    data[7] === 0x0a
  ) {
    return "image/png";
  }

  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "image/jpeg";
  }

  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return "audio/wav";
  }

  if (data.length >= 4 && data.subarray(0, 4).toString("ascii") === "OggS") {
    return data.includes("OpusHead") ? "audio/opus" : "audio/ogg";
  }

  if (
    data.length >= 4 &&
    data[0] === 0x49 &&
    data[1] === 0x44 &&
    data[2] === 0x33
  ) {
    return "audio/mpeg";
  }

  if (
    data.length >= 2 &&
    data[0] === 0xff &&
    data[1] !== undefined &&
    (data[1] & 0xf6) === 0xf0
  ) {
    return "audio/aac";
  }

  if (
    data.length >= 2 &&
    data[0] === 0xff &&
    data[1] !== undefined &&
    (data[1] & 0xe0) === 0xe0
  ) {
    return "audio/mpeg";
  }

  if (data.length >= 8 && data.subarray(4, 8).toString("ascii") === "ftyp") {
    return "audio/mp4";
  }

  if (
    data.length >= 4 &&
    data[0] === 0x1a &&
    data[1] === 0x45 &&
    data[2] === 0xdf &&
    data[3] === 0xa3
  ) {
    return "audio/webm";
  }

  return undefined;
}

export function assertImageInput(
  data: Buffer,
  declaredMimeType: string
): ImageMimeType {
  if (data.byteLength > MAX_IMAGE_INPUT_BYTES) {
    throw new AdapterProviderError(
      "PROVIDER_INVALID_INPUT",
      `Image input exceeds ${MAX_IMAGE_INPUT_BYTES} bytes`
    );
  }

  const detected = detectMediaMimeType(data);

  if (detected !== "image/png" && detected !== "image/jpeg" && detected !== "image/webp") {
    throw new AdapterProviderError(
      "PROVIDER_INVALID_INPUT",
      "Image input has an unsupported or unrecognized format"
    );
  }

  if (normalizeMimeType(declaredMimeType) !== detected) {
    throw new AdapterProviderError(
      "PROVIDER_INVALID_INPUT",
      "Image input MIME type does not match its content"
    );
  }

  return detected;
}

export function assertAudioInput(
  data: Buffer,
  declaredMimeType: string
): AudioMimeType {
  if (data.byteLength > MAX_AUDIO_INPUT_BYTES) {
    throw new AdapterProviderError(
      "PROVIDER_INVALID_INPUT",
      `Audio input exceeds ${MAX_AUDIO_INPUT_BYTES} bytes`
    );
  }

  const detected = detectMediaMimeType(data);
  const allowed: readonly string[] = [
    "audio/wav",
    "audio/mpeg",
    "audio/ogg",
    "audio/opus",
    "audio/aac",
    "audio/mp4",
    "audio/webm"
  ];

  if (detected === undefined || !allowed.includes(detected)) {
    throw new AdapterProviderError(
      "PROVIDER_INVALID_INPUT",
      "Audio input has an unsupported or unrecognized format"
    );
  }

  const normalizedDeclaredMimeType = normalizeMimeType(declaredMimeType);
  const containerCompatible =
    (detected === "audio/opus" && normalizedDeclaredMimeType === "audio/ogg") ||
    (detected === "audio/webm" &&
      (normalizedDeclaredMimeType === "audio/webm" ||
        normalizedDeclaredMimeType === "video/webm"));

  if (normalizedDeclaredMimeType !== detected && !containerCompatible) {
    throw new AdapterProviderError(
      "PROVIDER_INVALID_INPUT",
      "Audio input MIME type does not match its content"
    );
  }

  return detected as AudioMimeType;
}

export function assertImageOutput(
  data: Buffer,
  declaredMimeType: string | undefined,
  requirePng: boolean
): ImageMimeType {
  if (data.byteLength > MAX_IMAGE_RESULT_BYTES) {
    throw new AdapterProviderError(
      "PROVIDER_INVALID_OUTPUT",
      `Image result exceeds ${MAX_IMAGE_RESULT_BYTES} bytes`
    );
  }

  const detected = detectMediaMimeType(data);

  if (detected !== "image/png" && detected !== "image/jpeg" && detected !== "image/webp") {
    throw new AdapterProviderError(
      "PROVIDER_INVALID_OUTPUT",
      "Provider result is not a supported image"
    );
  }

  if (requirePng && detected !== "image/png") {
    throw new AdapterProviderError(
      "PROVIDER_INVALID_OUTPUT",
      "Cutout result must be a PNG image"
    );
  }

  if (
    declaredMimeType !== undefined &&
    normalizeMimeType(declaredMimeType) !== detected
  ) {
    throw new AdapterProviderError(
      "PROVIDER_INVALID_OUTPUT",
      "Provider result MIME type does not match its content"
    );
  }

  return detected;
}

export function extensionForImageMimeType(mimeType: ImageMimeType): string {
  if (mimeType === "image/jpeg") {
    return "jpg";
  }

  return mimeType === "image/webp" ? "webp" : "png";
}
