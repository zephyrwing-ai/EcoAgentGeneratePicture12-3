import { describe, expect, it } from "vitest";
import { MAX_IMAGE_RESULT_BYTES } from "../src/media.js";
import { defineProviderContractTests } from "./provider-contract.js";
import { createVolcGatewayFixture } from "./support.js";

defineProviderContractTests("volcengine", () => createVolcGatewayFixture());

describe("volcengine transport contract", () => {
  it("uses TOS staging for ASR and sends the official resource headers", async () => {
    const { gateway, audioKey, requests } = await createVolcGatewayFixture();

    await gateway.transcribe(
      {
        audio: {
          objectKey: audioKey,
          mimeType: "audio/wav"
        },
        language: "zh-CN"
      },
      {
        requestId: "req_volc_asr_headers",
        recordingId: "recording_1"
      }
    );

    const asr = requests.find((request) =>
      request.url.includes("openspeech.bytedance.com")
    );
    const upload = requests.find(
      (request) =>
        request.method === "PUT" &&
        request.url.includes("staging.example.test")
    );
    const asrBody =
      typeof asr?.body === "string" ? JSON.parse(asr.body) : undefined;

    expect(asr?.headers.get("x-api-resource-id")).toBe(
      "volc.bigasr.auc_turbo"
    );
    expect(asr?.headers.get("x-api-sequence")).toBe("-1");
    expect(asrBody.audio.url).toContain("staging.example.test");
    expect(asrBody.audio.url).not.toContain("minio");
    expect(asrBody.audio.language).toBe("zh-CN");
    expect(upload?.headers.get("content-type")).toBe("audio/wav");
    expect(upload?.body).toBeInstanceOf(Uint8Array);
  });

  it("sends scene references as provider Base64 data, never MinIO URLs", async () => {
    const { gateway, imageKey, requests } = await createVolcGatewayFixture();

    await gateway.generateScenes(
      {
        prompt: "Winter commute",
        references: [
          {
            objectKey: imageKey,
            mimeType: "image/png"
          }
        ],
        count: 1
      },
      {
        requestId: "req_volc_scene_base64"
      }
    );

    const scene = requests.find((request) =>
      request.url.endsWith("/images/generations")
    );
    const body =
      typeof scene?.body === "string" ? JSON.parse(scene.body) : undefined;

    expect(body.image).toMatch(/^data:image\/png;base64,/);
    expect(scene?.url).not.toContain("minio");
    expect(JSON.stringify(gateway.configuration)).not.toContain(
      "test-ark-key"
    );
  });
});

describe("gateway result boundary", () => {
  it.each([
    [401, "invalid credentials", "PROVIDER_AUTH_FAILED", false],
    [402, "quota exhausted", "PROVIDER_QUOTA_EXCEEDED", false],
    [429, "too many requests", "PROVIDER_RATE_LIMITED", true],
    [400, "content policy rejected", "PROVIDER_CONTENT_REJECTED", false]
  ] as const)(
    "normalizes HTTP %s to %s",
    async (status, message, code, retryable) => {
      const { gateway } = await createVolcGatewayFixture({
        fake: {
          chatError: { status, message }
        }
      });
      const error = await gateway
        .extractPrompt(
          {
            task: "fact_extraction",
            facts: {},
            transcript: "",
            userMessage: "extract"
          },
          {
            requestId: `req_volc_http_${status}`
          }
        )
        .catch((caught: unknown) => caught);

      expect(error).toMatchObject({ code, retryable });
    }
  );

  it("normalizes malformed model output instead of accepting plain text", async () => {
    const { gateway } = await createVolcGatewayFixture({
      fake: {
        invalidChatContent: true
      }
    });

    await expect(
      gateway.extractPrompt(
        {
          task: "fact_extraction",
          facts: {},
          transcript: "",
          userMessage: "extract"
        },
        {
          requestId: "req_volc_invalid_prompt"
        }
      )
    ).rejects.toMatchObject({
      code: "PROVIDER_INVALID_OUTPUT",
      retryable: true
    });
  });

  it("rejects an expired result link without writing it", async () => {
    const { gateway, imageKey, storage } = await createVolcGatewayFixture({
      fake: {
        cutoutExpiresAt: new Date(Date.now() - 1_000)
      }
    });

    await expect(
      gateway.removeBackground(
        {
          image: {
            objectKey: imageKey,
            mimeType: "image/png"
          }
        },
        {
          requestId: "req_volc_expired"
        }
      )
    ).rejects.toMatchObject({
      code: "PROVIDER_TIMEOUT",
      retryable: true
    });
    expect(
      [...storage.objects.keys()].some((key) => key.startsWith("provider-results/"))
    ).toBe(false);
  });

  it("rejects a result whose MIME type does not match its bytes", async () => {
    const { gateway, imageKey } = await createVolcGatewayFixture({
      fake: {
        cutoutResultBody: Buffer.from("not an image"),
        cutoutResultMimeType: "text/plain"
      }
    });

    await expect(
      gateway.removeBackground(
        {
          image: {
            objectKey: imageKey,
            mimeType: "image/png"
          }
        },
        {
          requestId: "req_volc_bad_mime"
        }
      )
    ).rejects.toMatchObject({
      code: "PROVIDER_INVALID_OUTPUT"
    });
  });

  it("rejects a provider result larger than the transfer limit", async () => {
    const { gateway, imageKey } = await createVolcGatewayFixture({
      fake: {
        cutoutResultBody: Buffer.alloc(MAX_IMAGE_RESULT_BYTES + 1),
        cutoutResultMimeType: "image/png"
      }
    });

    await expect(
      gateway.removeBackground(
        {
          image: {
            objectKey: imageKey,
            mimeType: "image/png"
          }
        },
        {
          requestId: "req_volc_too_large"
        }
      )
    ).rejects.toMatchObject({
      code: "PROVIDER_INVALID_OUTPUT"
    });
  });

  it("removes an object when MinIO read-back verification fails", async () => {
    const { gateway, imageKey, storage } = await createVolcGatewayFixture();
    storage.corruptResultReads = true;

    await expect(
      gateway.removeBackground(
        {
          image: {
            objectKey: imageKey,
            mimeType: "image/png"
          }
        },
        {
          requestId: "req_volc_readback"
        }
      )
    ).rejects.toMatchObject({
      code: "PROVIDER_INVALID_OUTPUT"
    });
    expect(
      [...storage.objects.keys()].some((key) => key.startsWith("provider-results/"))
    ).toBe(false);
    expect(storage.removals.some((key) => key.startsWith("provider-results/"))).toBe(
      true
    );
  });

  it("records redacted telemetry without URLs, keys, or provider input", async () => {
    const { gateway, observer } = await createVolcGatewayFixture({
      fake: {
        chatError: {
          status: 400,
          message:
            "bad image https://results.example.test/private.png?X-Amz-Signature=secret " +
            "api_key=hidden-key"
        }
      }
    });

    const error = await gateway
      .extractPrompt(
        {
          task: "prompt_plan",
          facts: {
            secretFact: "provider-input-must-not-be-recorded"
          },
          transcript: "private transcript",
          userMessage: "private prompt"
        },
        {
          requestId: "req_volc_redaction"
        }
      )
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      code: "PROVIDER_INVALID_INPUT"
    });

    const serialized = JSON.stringify(observer.calls);
    expect(serialized).not.toContain("https://");
    expect(serialized).not.toContain("hidden-key");
    expect(serialized).not.toContain("provider-input-must-not-be-recorded");
    expect(serialized).not.toContain("private transcript");
    expect(observer.calls[0]).toMatchObject({
      capability: "prompt_extraction",
      status: "failed",
      normalizedErrorCode: "PROVIDER_INVALID_INPUT"
    });
    expect(JSON.stringify(error)).not.toContain("https://");
  });
});
