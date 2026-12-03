import { describe, expect, it } from "vitest";
import { ProviderGatewayError } from "../src/index.js";
import { defineProviderContractTests } from "./provider-contract.js";
import { createMockFixture } from "./support.js";

defineProviderContractTests("mock", () => createMockFixture());

describe("mock provider scenarios", () => {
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

  it("maps a stalled mock call to a retryable timeout", async () => {
    const { gateway, imageKey } = await createMockFixture({
      settings: {
        requestTimeoutMs: 10
      },
      mock: {
        scenario: "timeout"
      }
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
          requestId: "req_mock_timeout"
        }
      )
      .catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      code: "PROVIDER_TIMEOUT",
      retryable: true
    });
  });
});
