import sharp from "sharp";
import type { ProductQualityStatus } from "@eco/contracts";

export type ImageQualityIssue =
  | "too_small"
  | "blur"
  | "underexposed"
  | "overexposed"
  | "low_contrast"
  | "subject_edge"
  | "busy_background";

export type ProcessedImage = {
  format: "jpeg" | "png" | "webp";
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  width: number;
  height: number;
  original: Buffer;
  normalized: Buffer;
  thumbnail: Buffer;
  qualityStatus: ProductQualityStatus;
  qualityIssues: ImageQualityIssue[];
};

export class ImageProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageProcessingError";
  }
}

function formatMimeType(format: string): ProcessedImage["mimeType"] {
  if (format === "jpeg" || format === "jpg") {
    return "image/jpeg";
  }
  if (format === "png") {
    return "image/png";
  }
  if (format === "webp") {
    return "image/webp";
  }
  throw new ImageProcessingError("只支持 JPEG、PNG、WebP 图片");
}

function encodeOriginal(
  image: sharp.Sharp,
  format: ProcessedImage["format"]
): Promise<Buffer> {
  if (format === "jpeg") {
    return image.jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  }
  if (format === "webp") {
    return image.webp({ quality: 92 }).toBuffer();
  }
  return image.png({ compressionLevel: 8 }).toBuffer();
}

function isRejectingIssue(issue: ImageQualityIssue): boolean {
  return (
    issue === "too_small" ||
    issue === "blur" ||
    issue === "underexposed" ||
    issue === "overexposed"
  );
}

export async function processImage(buffer: Buffer): Promise<ProcessedImage> {
  if (buffer.byteLength === 0) {
    throw new ImageProcessingError("图片为空");
  }

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer, {
      failOn: "error",
      limitInputPixels: 50_000_000
    }).metadata();
  } catch {
    throw new ImageProcessingError("图片无法解码");
  }

  const mimeType = formatMimeType(metadata.format ?? "");
  const format = mimeType === "image/jpeg" ? "jpeg" : mimeType === "image/png" ? "png" : "webp";
  const oriented = sharp(buffer, {
    failOn: "error",
    limitInputPixels: 50_000_000
  }).rotate();
  const normalizedImage = oriented.clone().resize({
    width: 2_400,
    height: 2_400,
    fit: "inside",
    withoutEnlargement: true
  });
  const [original, normalized, thumbnail, resolved, stats, focus] = await Promise.all([
    encodeOriginal(oriented.clone(), format),
    normalizedImage.clone().png({ compressionLevel: 8 }).toBuffer(),
    normalizedImage
      .clone()
      .resize({
        width: 640,
        height: 640,
        fit: "inside",
        withoutEnlargement: true
      })
      .webp({ quality: 82 })
      .toBuffer(),
    normalizedImage.clone().toBuffer({ resolveWithObject: true }),
    oriented.clone().greyscale().stats(),
    oriented
      .clone()
      .greyscale()
      .convolve({
        width: 3,
        height: 3,
        kernel: [-1, -1, -1, -1, 8, -1, -1, -1, -1]
      })
      .stats()
  ]);

  const width = resolved.info.width;
  const height = resolved.info.height;
  const mean = stats.channels[0]?.mean ?? 0;
  const contrast = stats.channels[0]?.stdev ?? 0;
  const focusScore = focus.channels[0]?.stdev ?? 0;
  const aspect = width / height;
  const issues: ImageQualityIssue[] = [];

  if (width < 400 || height < 400) {
    issues.push("too_small");
  }
  if (focusScore < 7) {
    issues.push("blur");
  }
  if (mean < 30) {
    issues.push("underexposed");
  }
  if (mean > 235) {
    issues.push("overexposed");
  }
  if (contrast < 12) {
    issues.push("low_contrast");
  }
  if (aspect > 3 || aspect < 1 / 3) {
    issues.push("subject_edge");
  }
  if (contrast > 80) {
    issues.push("busy_background");
  }

  const qualityStatus: ProductQualityStatus = issues.some(isRejectingIssue)
    ? "replace_required"
    : issues.length > 0
      ? "retake_suggested"
      : "passed";

  return {
    format,
    mimeType,
    width,
    height,
    original,
    normalized,
    thumbnail,
    qualityStatus,
    qualityIssues: issues
  };
}
