import {
  apiErrorSchema,
  productDetailSchema,
  productListSchema,
  productVoiceStateSchema,
  voiceTranscriptViewSchema,
  type AuthSession,
  type ProductAssetPurpose,
  type ProductDetail,
  type ProductFactInput,
  type ProductList,
  type ProductVoiceState,
  type VoiceTranscriptView
} from "@eco/contracts";

export class ProductApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    code: string,
    status: number,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ProductApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function parseError(response: Response): Promise<ProductApiError> {
  const payload = await response.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(payload);
  if (parsed.success) {
    return new ProductApiError(
      parsed.data.error.code,
      response.status,
      parsed.data.error.message,
      parsed.data.error.details
    );
  }
  return new ProductApiError(
    "INTERNAL_ERROR",
    response.status,
    "请求失败，请稍后重试"
  );
}

async function request<T>(
  url: string,
  options: {
    method?: string;
    csrfToken?: string;
    body?: unknown;
    parse: (value: unknown) => T;
  }
): Promise<T> {
  const headers = new Headers();
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  if (options.csrfToken !== undefined) {
    headers.set("x-csrf-token", options.csrfToken);
  }

  const response = await fetch(url, {
    method: options.method ?? "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) })
  });

  if (!response.ok) {
    throw await parseError(response);
  }
  return options.parse(await response.json());
}

export async function listProducts(): Promise<ProductList> {
  return request("/api/products", {
    parse: (value) => productListSchema.parse(value)
  });
}

export async function createProduct(session: AuthSession): Promise<ProductDetail> {
  return request("/api/products", {
    method: "POST",
    csrfToken: session.csrfToken,
    parse: (value) => productDetailSchema.parse(value)
  });
}

export async function getProduct(productId: string): Promise<ProductDetail> {
  return request(`/api/products/${encodeURIComponent(productId)}`, {
    parse: (value) => productDetailSchema.parse(value)
  });
}

export async function saveProductFacts(
  productId: string,
  revision: number,
  facts: readonly ProductFactInput[],
  csrfToken: string
): Promise<ProductDetail> {
  return request(`/api/products/${encodeURIComponent(productId)}/facts`, {
    method: "PUT",
    csrfToken,
    body: { revision, facts },
    parse: (value) => productDetailSchema.parse(value)
  });
}

export async function updateProductFields(
  productId: string,
  revision: number,
  patch: {
    name?: string;
    shape?: "backpack" | "tote" | "generic";
    targetPlatform?: string;
    currency?: string;
  },
  csrfToken: string
): Promise<ProductDetail> {
  return request(`/api/products/${encodeURIComponent(productId)}`, {
    method: "PATCH",
    csrfToken,
    body: { revision, ...patch },
    parse: (value) => productDetailSchema.parse(value)
  });
}

export async function uploadProductAsset(
  productId: string,
  file: File,
  purpose: ProductAssetPurpose,
  csrfToken: string
): Promise<ProductDetail> {
  const form = new FormData();
  form.set("file", file);
  form.set("purpose", purpose);
  const response = await fetch(
    `/api/products/${encodeURIComponent(productId)}/assets`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "x-csrf-token": csrfToken
      },
      body: form
    }
  );
  if (!response.ok) {
    throw await parseError(response);
  }
  return productDetailSchema.parse(await response.json());
}

export async function updateProductAsset(
  productId: string,
  assetId: string,
  patch: { purpose?: ProductAssetPurpose; acceptedForUse?: boolean },
  csrfToken: string
): Promise<ProductDetail> {
  return request(
    `/api/products/${encodeURIComponent(productId)}/assets/${encodeURIComponent(assetId)}`,
    {
      method: "PATCH",
      csrfToken,
      body: patch,
      parse: (value) => productDetailSchema.parse(value)
    }
  );
}

export async function deleteProductAsset(
  productId: string,
  assetId: string,
  csrfToken: string
): Promise<ProductDetail> {
  return request(
    `/api/products/${encodeURIComponent(productId)}/assets/${encodeURIComponent(assetId)}`,
    {
      method: "DELETE",
      csrfToken,
      parse: (value) => productDetailSchema.parse(value)
    }
  );
}

export async function getProductVoice(
  productId: string
): Promise<ProductVoiceState> {
  return request(`/api/products/${encodeURIComponent(productId)}/voice`, {
    parse: (value) => productVoiceStateSchema.parse(value)
  });
}

export async function uploadRecording(
  productId: string,
  blob: Blob,
  fileName: string,
  csrfToken: string
): Promise<void> {
  const form = new FormData();
  form.set("file", blob, fileName);
  const response = await fetch(
    `/api/products/${encodeURIComponent(productId)}/recordings`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: { "x-csrf-token": csrfToken },
      body: form
    }
  );
  if (!response.ok) {
    throw await parseError(response);
  }
}

export async function retranscribeRecording(
  recordingId: string,
  csrfToken: string
): Promise<void> {
  const response = await fetch(
    `/api/recordings/${encodeURIComponent(recordingId)}/transcribe`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: { "x-csrf-token": csrfToken }
    }
  );
  if (!response.ok) {
    throw await parseError(response);
  }
}

export async function manualTranscript(
  recordingId: string,
  text: string,
  csrfToken: string
): Promise<VoiceTranscriptView> {
  return request(
    `/api/recordings/${encodeURIComponent(recordingId)}/manual-transcript`,
    {
      method: "POST",
      csrfToken,
      body: { text },
      parse: (value) => voiceTranscriptViewSchema.parse(value)
    }
  );
}

export async function updateTranscript(
  transcriptId: string,
  editedText: string,
  csrfToken: string
): Promise<VoiceTranscriptView> {
  return request(`/api/transcripts/${encodeURIComponent(transcriptId)}`, {
    method: "PATCH",
    csrfToken,
    body: { editedText },
    parse: (value) => voiceTranscriptViewSchema.parse(value)
  });
}

export async function extractTranscript(
  transcriptId: string,
  csrfToken: string
): Promise<VoiceTranscriptView> {
  return request(
    `/api/transcripts/${encodeURIComponent(transcriptId)}/extract`,
    {
      method: "POST",
      csrfToken,
      parse: (value) => voiceTranscriptViewSchema.parse(value)
    }
  );
}

export async function applyCandidates(
  transcriptId: string,
  candidateIds: readonly string[],
  revision: number,
  csrfToken: string
): Promise<ProductDetail> {
  return request(
    `/api/transcripts/${encodeURIComponent(transcriptId)}/apply`,
    {
      method: "POST",
      csrfToken,
      body: { candidateIds, revision },
      parse: (value) => productDetailSchema.parse(value)
    }
  );
}
