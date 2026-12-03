import { describe, expect, it } from "vitest";
import {
  ProviderGatewayError,
  redactProviderDiagnostic
} from "../src/index.js";
import { defineProviderContractTests } from "./provider-contract.js";
import { createMockFixture } from "./support.js";

defineProviderContractTests("mock", () => createMockFixture());

describe("mock provider scenarios", () => {
  it("redacts exact sensitive values in raw and JSON-escaped form", () => {
    const sensitiveValue = "private \"fact\"\nvalue";
    const jsonEscaped = JSON.stringify(sensitiveValue).slice(1, -1);
    const diagnostic = `provider echoed ${sensitiveValue} and ${jsonEscaped}`;
    const redacted = redactProviderDiagnostic(diagnostic, [sensitiveValue]);

    expect(redacted).not.toContain(sensitiveValue);
    expect(redacted).not.toContain(jsonEscaped);
  });

  it("returns partial success without discarding successful artifacts", async () => {
    const { gateway, imageKey, observer } = await createMockFixture({
      mock: {
        scenario: "partial_success"
      }
    });
    const result = await gateway.generateScenes(
      {
        prompt: "Three scene variants",
        references: [
          {
            objectKey: imageKey,
            mimeType: "image/png"
          }
        ],
        count: 3
      },
      {
        requestId: "req_mock_partial"
      }
    );

    expect(result.artifacts).toHaveLength(2);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.retryable).toBe(true);
    expect(observer.calls[0]).toMatchObject({
      status: "partial",
      normalizedErrorCode: "PROVIDER_RATE_LIMITED",
      outputUnits: 2
    });
  });

  it.each([
    ["rate_limited", "PROVIDER_RATE_LIMITED", true],
    ["content_rejected", "PROVIDER_CONTENT_REJECTED", false],
    ["invalid_output", "PROVIDER_INVALID_OUTPUT", true]
  ] as const)(
    "maps %s to %s",
    async (scenario, code, retryable) => {
      const { gateway, imageKey } = await createMockFixture({
        mock: { scenario }
      });

      const error = await gateway
        .removeBackground(
          {
            image: {
              objectKey: imageKey,
              mimeType: "image/png"
            }
          },
          {
            requestId: `req_mock_${scenario}`
          }
        )
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ProviderGatewayError);
      expect(error).toMatchObject({ code, retryable });
    }
  );

});

describe("gateway storage cancellation", () => {
  it("cancels even when an injected store ignores its signal", async () => {
    const { gateway, storage, imageKey } = await createMockFixture();
    const controller = new AbortController();
    storage.statObject = () => new Promise(() => undefined);

    const call = gateway.removeBackground(
      {
        image: {
          objectKey: imageKey,
          mimeType: "image/png"
        }
      },
      {
        requestId: "req_mock_uncooperative_store",
        signal: controller.signal
      }
    );
    controller.abort();

    await expect(call).rejects.toMatchObject({
      code: "PROVIDER_CANCELLED"
    });
  });

  it("cancels a stalled private input read", async () => {
    const { gateway, storage, imageKey } = await createMockFixture();
    const controller = new AbortController();
    storage.stallInputRead = true;

    const call = gateway.removeBackground(
      {
        image: {
          objectKey: imageKey,
          mimeType: "image/png"
        }
      },
      {
        requestId: "req_mock_input_abort",
        signal: controller.signal
      }
    );

    await storage.inputReadStarted.promise;
    controller.abort();

    await expect(call).rejects.toMatchObject({
      code: "PROVIDER_CANCELLED",
      retryable: false
    });
    expect(storage.signals.read.at(-1)?.aborted).toBe(true);
  });

  it("applies the request deadline while an input read is stalled", async () => {
    const { gateway, storage, imageKey } = await createMockFixture({
      settings: {
        requestTimeoutMs: 20
      }
    });
    storage.stallInputRead = true;

    await expect(
      gateway.removeBackground(
        {
          image: {
            objectKey: imageKey,
            mimeType: "image/png"
          }
        },
        {
          requestId: "req_mock_input_timeout"
        }
      )
    ).rejects.toMatchObject({
      code: "PROVIDER_TIMEOUT",
      retryable: true
    });
    expect(storage.signals.read.at(-1)?.aborted).toBe(true);
  });

  it("cancels an interrupted result write and removes its object", async () => {
    const { gateway, storage, imageKey } = await createMockFixture();
    const controller = new AbortController();
    storage.stallResultWrite = true;

    const call = gateway.removeBackground(
      {
        image: {
          objectKey: imageKey,
          mimeType: "image/png"
        }
      },
      {
        requestId: "req_mock_write_abort",
        signal: controller.signal
      }
    );

    await storage.resultWriteStarted.promise;
    controller.abort();

    await expect(call).rejects.toMatchObject({
      code: "PROVIDER_CANCELLED"
    });
    expect(storage.signals.put.at(-1)?.aborted).toBe(true);
    expect(
      storage.removals.some((key) => key.startsWith("provider-results/"))
    ).toBe(true);
  });

  it("cancels a stalled read-back and removes the written object", async () => {
    const { gateway, storage, imageKey } = await createMockFixture();
    const controller = new AbortController();
    storage.stallResultReadBack = true;

    const call = gateway.removeBackground(
      {
        image: {
          objectKey: imageKey,
          mimeType: "image/png"
        }
      },
      {
        requestId: "req_mock_readback_abort",
        signal: controller.signal
      }
    );

    await storage.resultReadBackStarted.promise;
    controller.abort();

    await expect(call).rejects.toMatchObject({
      code: "PROVIDER_CANCELLED"
    });
    expect(storage.signals.read.at(-1)?.aborted).toBe(true);
    expect(
      storage.removals.some((key) => key.startsWith("provider-results/"))
    ).toBe(true);
  });
});
