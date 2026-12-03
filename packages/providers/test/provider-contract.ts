import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PROVIDER_REQUEST_TIMEOUT_MS,
  type ProviderGateway
} from "@eco/contracts";
import type { MemoryObjectStore } from "./support.js";

export type ProviderContractFixture = {
  gateway: ProviderGateway;
  storage: MemoryObjectStore;
  imageKey: string;
  audioKey: string;
  createTimeoutGateway(): ProviderGateway;
  createZeroSuccessGateway(): Promise<{
    gateway: ProviderGateway;
    imageKey: string;
  }>;
};

export function defineProviderContractTests(
  name: string,
  createFixture: () => Promise<ProviderContractFixture>
): void {
  describe(`${name} provider contract`, () => {
    it("returns a normalized prompt extraction result and usage", async () => {
      const { gateway } = await createFixture();
      const result = await gateway.extractPrompt(
        {
          task: "prompt_plan",
          facts: {
            capacity: "12L"
          },
          transcript: "通勤保温",
          userMessage: "生成四套图"
        },
        {
          requestId: "req_contract_prompt"
        }
      );

      expect(result.model).toBe("doubao-seed-2.1-lite");
      expect(result.structured).toEqual(expect.any(Object));
      expect(result.text.length).toBeGreaterThan(0);
    });

    it("transcribes a private audio object and records the stable model", async () => {
      const { gateway, audioKey } = await createFixture();
      const result = await gateway.transcribe(
        {
          audio: {
            objectKey: audioKey,
            mimeType: "audio/wav"
          },
          language: "zh-CN"
        },
        {
          requestId: "req_contract_audio",
          recordingId: "recording_1"
        }
      );

      expect(result.language).toBe("zh-CN");
      expect(result.text.length).toBeGreaterThan(0);
      expect(result.model).toBe("volc.bigasr.auc_turbo");
    });

    it("turns a cutout URL into a verified private PNG artifact", async () => {
      const { gateway, imageKey, storage } = await createFixture();
      const result = await gateway.removeBackground(
        {
          image: {
            objectKey: imageKey,
            mimeType: "image/png"
          }
        },
        {
          requestId: "req_contract_cutout",
          jobId: "job_1"
        }
      );
      const stored = storage.objects.get(result.artifact.objectKey);

      expect(result.artifact.mimeType).toBe("image/png");
      expect(result.artifact.sha256).toBe(
        createHash("sha256")
          .update(stored?.body ?? Buffer.alloc(0))
          .digest("hex")
      );
      expect(stored?.body).toEqual(expect.any(Buffer));
      expect(storage.removals).not.toContain(result.artifact.objectKey);
    });

    it("stores scene outputs before returning them", async () => {
      const { gateway, imageKey, storage } = await createFixture();
      const result = await gateway.generateScenes(
        {
          prompt: "A winter commute scene",
          references: [
            {
              objectKey: imageKey,
              mimeType: "image/png"
            }
          ],
          count: 1
        },
        {
          requestId: "req_contract_scene",
          jobId: "job_1"
        }
      );

      expect(result.failures).toEqual([]);
      expect(result.artifacts).toHaveLength(1);
      expect(
        result.artifacts.every((artifact) =>
          storage.objects.has(artifact.objectKey)
        )
      ).toBe(true);
    });

    it("normalizes the default timeout scenario to PROVIDER_TIMEOUT", async () => {
      const { createTimeoutGateway } = await createFixture();
      const gateway = createTimeoutGateway();
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout"]
      });

      try {
        const rejection = expect(
          gateway.extractPrompt(
            {
              task: "fact_extraction",
              facts: {},
              transcript: "",
              userMessage: "timeout"
            },
            {
              requestId: "req_contract_default_timeout"
            }
          )
        ).rejects.toMatchObject({
          code: "PROVIDER_TIMEOUT",
          retryable: true
        });

        await vi.advanceTimersByTimeAsync(DEFAULT_PROVIDER_REQUEST_TIMEOUT_MS);
        await rejection;
      } finally {
        vi.useRealTimers();
      }
    });

    it("treats a scene generation with zero successes as a failed call", async () => {
      const fixture = await createFixture();
      const { gateway, imageKey } = await fixture.createZeroSuccessGateway();

      await expect(
        gateway.generateScenes(
          {
            prompt: "A scene with no successful artifacts",
            references: [
              {
                objectKey: imageKey,
                mimeType: "image/png"
              }
            ],
            count: 1
          },
          {
            requestId: "req_contract_zero_success"
          }
        )
      ).rejects.toMatchObject({
        code: "PROVIDER_RATE_LIMITED",
        retryable: true
      });
    });

    it("cancels every capability through the same signal contract", async () => {
      const { gateway, imageKey, audioKey } = await createFixture();
      const controller = new AbortController();
      controller.abort();

      await expect(
        gateway.extractPrompt(
          {
            task: "fact_extraction",
            facts: {},
            transcript: "",
            userMessage: ""
          },
          {
            requestId: "req_contract_cancel_prompt",
            signal: controller.signal
          }
        )
      ).rejects.toMatchObject({
        code: "PROVIDER_CANCELLED"
      });
      await expect(
        gateway.transcribe(
          {
            audio: {
              objectKey: audioKey,
              mimeType: "audio/wav"
            },
            language: "zh-CN"
          },
          {
            requestId: "req_contract_cancel_audio",
            signal: controller.signal
          }
        )
      ).rejects.toMatchObject({
        code: "PROVIDER_CANCELLED"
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
            requestId: "req_contract_cancel",
            signal: controller.signal
          }
        )
      ).rejects.toMatchObject({
        code: "PROVIDER_CANCELLED"
      });
      await expect(
        gateway.generateScenes(
          {
            prompt: "cancelled",
            references: [
              {
                objectKey: imageKey,
                mimeType: "image/png"
              }
            ],
            count: 1
          },
          {
            requestId: "req_contract_cancel_scene",
            signal: controller.signal
          }
        )
      ).rejects.toMatchObject({
        code: "PROVIDER_CANCELLED"
      });
    });
  });
}
