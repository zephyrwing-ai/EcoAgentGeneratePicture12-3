import { describe, expect, it } from "vitest";
import { MultipartError, parseMultipart } from "../src/multipart.js";

const BOUNDARY = "X-BOUNDARY";
const CONTENT_TYPE = `multipart/form-data; boundary=${BOUNDARY}`;

type Part = {
  name: string;
  filename?: string;
  type?: string;
  data: Buffer;
};

function multipartBody(parts: readonly Part[]): Buffer {
  const chunks: Buffer[] = [];

  for (const part of parts) {
    const filename = part.filename === undefined ? "" : `; filename="${part.filename}"`;
    const contentType = part.type === undefined ? "" : `Content-Type: ${part.type}\r\n`;
    chunks.push(
      Buffer.from(
        `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${part.name}"${filename}\r\n${contentType}\r\n`
      )
    );
    chunks.push(part.data);
    chunks.push(Buffer.from("\r\n"));
  }

  chunks.push(Buffer.from(`--${BOUNDARY}--\r\n`));
  return Buffer.concat(chunks);
}

describe("multipart parser", () => {
  it("parses text fields and a file", () => {
    const parsed = parseMultipart(
      multipartBody([
        { name: "purpose", data: Buffer.from("front") },
        {
          name: "file",
          filename: "photo.png",
          type: "image/png",
          data: Buffer.from("image-bytes")
        }
      ]),
      CONTENT_TYPE,
      1024
    );

    expect(parsed.fields).toEqual({ purpose: "front" });
    expect(parsed.file?.fieldName).toBe("file");
    expect(parsed.file?.filename).toBe("photo.png");
    expect(parsed.file?.mimeType).toBe("image/png");
    expect(parsed.file?.data.toString()).toBe("image-bytes");
  });

  it("does not treat a boundary-like sequence inside file data as a delimiter", () => {
    const content = Buffer.from("hello --X-BOUNDARY world");
    const parsed = parseMultipart(
      multipartBody([
        {
          name: "file",
          filename: "voice.webm",
          type: "audio/webm",
          data: content
        }
      ]),
      CONTENT_TYPE,
      1024
    );

    expect(parsed.file?.data.equals(content)).toBe(true);
  });

  it("rejects files larger than the configured limit", () => {
    expect(() =>
      parseMultipart(
        multipartBody([
          {
            name: "file",
            filename: "large.bin",
            type: "application/octet-stream",
            data: Buffer.alloc(11)
          }
        ]),
        CONTENT_TYPE,
        10
      )
    ).toThrow(MultipartError);
  });

  it("rejects a body without a closing boundary", () => {
    const body = multipartBody([
      { name: "purpose", data: Buffer.from("front") }
    ]).subarray(0, -`--${BOUNDARY}--\r\n`.length);

    expect(() => parseMultipart(body, CONTENT_TYPE, 1024)).toThrow(MultipartError);
  });
});
