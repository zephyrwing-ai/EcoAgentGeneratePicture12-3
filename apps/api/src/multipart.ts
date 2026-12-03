export type MultipartFile = {
  fieldName: string;
  filename: string;
  mimeType: string;
  data: Buffer;
};

export type MultipartPayload = {
  fields: Record<string, string>;
  file: MultipartFile | null;
};

export class MultipartError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 422) {
    super(message);
    this.name = "MultipartError";
    this.statusCode = statusCode;
  }
}

function boundaryFrom(contentType: string): string {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  const boundary = match?.[1] ?? match?.[2]?.trim();
  if (boundary === undefined || boundary.length === 0) {
    throw new MultipartError("缺少 multipart boundary");
  }
  return boundary;
}

function headerValue(headers: string, name: string): string | undefined {
  const expression = new RegExp(`^${name}:\\s*(.+)$`, "im");
  return expression.exec(headers)?.[1]?.trim();
}

function dispositionValue(
  disposition: string,
  name: "name" | "filename"
): string | undefined {
  const expression = new RegExp(`${name}=(?:"([^"]*)"|([^;]+))`, "i");
  const match = expression.exec(disposition);
  return match?.[1] ?? match?.[2]?.trim();
}

export function parseMultipart(
  body: Buffer,
  contentType: string,
  maxFileBytes: number
): MultipartPayload {
  if (!/^multipart\/form-data\b/i.test(contentType)) {
    throw new MultipartError("请求必须使用 multipart/form-data");
  }
  const boundary = boundaryFrom(contentType);
  const delimiter = Buffer.from(`--${boundary}`, "latin1");
  const partSeparator = Buffer.concat([Buffer.from("\r\n"), delimiter]);
  const headerEndMarker = Buffer.from("\r\n\r\n");
  const fields: Record<string, string> = {};
  let file: MultipartFile | null = null;
  let offset: number;

  if (body.subarray(0, delimiter.length).equals(delimiter)) {
    offset = 0;
  } else {
    const firstSeparator = body.indexOf(partSeparator);
    if (firstSeparator < 0) {
      throw new MultipartError("multipart 结构无效");
    }
    offset = firstSeparator + 2;
  }

  while (offset >= 0) {
    const partStart = offset + delimiter.length;
    if (body[partStart] === 0x2d && body[partStart + 1] === 0x2d) {
      break;
    }

    const headerStart =
      body[partStart] === 0x0d && body[partStart + 1] === 0x0a
        ? partStart + 2
        : partStart;
    const headerEnd = body.indexOf(headerEndMarker, headerStart);
    if (headerEnd < 0) {
      throw new MultipartError("multipart 头部无效");
    }

    const contentStart = headerEnd + headerEndMarker.length;
    const nextSeparator = body.indexOf(partSeparator, contentStart);
    if (nextSeparator < 0) {
      throw new MultipartError("multipart 缺少结束边界");
    }

    const headers = body.subarray(headerStart, headerEnd).toString("latin1");
    const content = body.subarray(contentStart, nextSeparator);
    const disposition = headerValue(headers, "content-disposition");
    if (disposition === undefined) {
      throw new MultipartError("multipart 缺少 content-disposition");
    }
    const name = dispositionValue(disposition, "name");
    const filename = dispositionValue(disposition, "filename");

    if (name === undefined) {
      throw new MultipartError("multipart 字段缺少名称");
    }

    if (filename !== undefined) {
      if (file !== null) {
        throw new MultipartError("一次只能上传一个文件");
      }
      if (content.byteLength > maxFileBytes) {
        throw new MultipartError(
          `文件超过 ${Math.floor(maxFileBytes / 1024 / 1024)} MB`,
          413
        );
      }
      file = {
        fieldName: name,
        filename,
        mimeType: headerValue(headers, "content-type") ?? "application/octet-stream",
        data: Buffer.from(content)
      };
    } else {
      fields[name] = content.toString("utf8");
    }

    offset = nextSeparator + 2;
  }

  return { fields, file };
}
