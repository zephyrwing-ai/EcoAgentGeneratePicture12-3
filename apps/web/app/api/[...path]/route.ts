import { randomUUID } from "node:crypto";
import { REQUEST_ID_HEADER, isValidRequestId } from "@eco/contracts";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    path: string[];
  }>;
};

const requestHeadersToDrop = new Set([
  "connection",
  "content-length",
  "host",
  "transfer-encoding"
]);

const responseHeadersToDrop = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "transfer-encoding"
]);

let upstreamUrlValue: URL | undefined;

function upstreamUrl(): URL {
  if (upstreamUrlValue === undefined) {
    upstreamUrlValue = new URL(process.env.API_INTERNAL_URL ?? "http://127.0.0.1:3001");
  }

  return upstreamUrlValue;
}

function requestId(request: Request): string {
  const candidate = request.headers.get(REQUEST_ID_HEADER);

  if (candidate !== null && isValidRequestId(candidate)) {
    return candidate;
  }

  return `req_${randomUUID().replaceAll("-", "")}`;
}

async function proxy(request: Request, context: RouteContext): Promise<Response> {
  const { path } = await context.params;
  const id = requestId(request);
  const incomingUrl = new URL(request.url);
  const target = new URL(
    `/api/${path.map((segment) => encodeURIComponent(segment)).join("/")}`,
    upstreamUrl()
  );
  target.search = incomingUrl.search;

  const headers = new Headers();

  for (const [name, value] of request.headers.entries()) {
    if (!requestHeadersToDrop.has(name.toLowerCase())) {
      headers.set(name, value);
    }
  }

  headers.set(REQUEST_ID_HEADER, id);
  headers.set("x-forwarded-host", incomingUrl.host);
  headers.set("x-forwarded-proto", incomingUrl.protocol.replace(":", ""));

  const hasBody = request.method !== "GET" && request.method !== "HEAD";

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: "manual",
      cache: "no-store",
      signal: request.signal,
      ...(hasBody ? { duplex: "half" } : {})
    } as RequestInit & { duplex?: "half" });

    const responseHeaders = new Headers();

    for (const [name, value] of upstream.headers.entries()) {
      if (name.toLowerCase() === "set-cookie") {
        continue;
      }

      if (!responseHeadersToDrop.has(name.toLowerCase())) {
        responseHeaders.append(name, value);
      }
    }

    const setCookies =
      (
        upstream.headers as Headers & {
          getSetCookie?: () => string[];
        }
      ).getSetCookie?.() ?? [];

    for (const cookie of setCookies) {
      responseHeaders.append("set-cookie", cookie);
    }

    responseHeaders.set(REQUEST_ID_HEADER, upstream.headers.get(REQUEST_ID_HEADER) ?? id);

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders
    });
  } catch {
    return Response.json(
      {
        error: {
          code: "PROVIDER_UNAVAILABLE",
          message: "应用 API 暂不可用。",
          requestId: id
        }
      },
      {
        status: 503,
        headers: {
          "cache-control": "no-store",
          [REQUEST_ID_HEADER]: id
        }
      }
    );
  }
}

export {
  proxy as DELETE,
  proxy as GET,
  proxy as HEAD,
  proxy as OPTIONS,
  proxy as PATCH,
  proxy as POST,
  proxy as PUT
};
