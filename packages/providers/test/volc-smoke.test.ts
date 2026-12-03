import { describe, expect, it } from "vitest";
import { MinioObjectStore } from "@eco/storage";
import { createProviderGateway } from "../src/index.js";

const enabled = process.env.VOLC_SMOKE === "1";

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.length === 0) {
    throw new Error(`VOLC_SMOKE requires ${name}`);
  }
  return value;
}

describe.skipIf(!enabled)("explicit Volc billing smoke", () => {
  it(
    "runs four capabilities and transfers image results into private MinIO",
    async () => {
      const storage = new MinioObjectStore({
        endPoint: required("MINIO_ENDPOINT"),
        port: Number(process.env.MINIO_PORT ?? "9000"),
        useSSL: process.env.MINIO_USE_SSL === "true",
        accessKey: required("MINIO_ROOT_USER"),
        secretKey: required("MINIO_ROOT_PASSWORD"),
        bucket: required("MINIO_BUCKET")
      });
      const sharedKey = process.env.VOLC_API_KEY;
      const gateway = createProviderGateway({
        settings: {
          mode: "volcengine",
          keys: {
            ark: process.env.ARK_API_KEY ?? sharedKey,
            mediaKit: process.env.MEDIAKIT_API_KEY ?? sharedKey,
            speech: process.env.SPEECH_API_KEY ?? sharedKey
          },
          arkBaseUrl:
            process.env.ARK_BASE_URL ?? "https://ark.cn-beijing.volces.com/api/v3",
          promptModel: process.env.ARK_PROMPT_MODEL ?? "doubao-seed-2-1-lite-260915",
          imageModel:
            process.env.ARK_IMAGE_MODEL ?? "doubao-seedream-5-0-flash-260915",
          asrResourceId:
            process.env.VOLC_ASR_RESOURCE_ID ?? "volc.bigasr.auc_turbo",
          inputStaging: "tos",
          tos: {
            endpoint: required("TOS_ENDPOINT"),
            region: required("TOS_REGION"),
            bucket: required("TOS_BUCKET_STAGING"),
            accessKey: required("TOS_ACCESS_KEY"),
            secretKey: required("TOS_SECRET_KEY")
          },
          requestTimeoutMs: 180_000
        },
        storage
      });
      const image = {
        objectKey: required("VOLC_SMOKE_IMAGE_OBJECT_KEY"),
        mimeType: required("VOLC_SMOKE_IMAGE_MIME")
      };
      const audio = {
        objectKey: required("VOLC_SMOKE_AUDIO_OBJECT_KEY"),
        mimeType: required("VOLC_SMOKE_AUDIO_MIME")
      };
      const requestId = `smoke_${Date.now()}`;

      const prompt = await gateway.extractPrompt(
        {
          task: "fact_extraction",
          facts: { capacity: "12L" },
          transcript: "",
          userMessage: "Extract confirmed facts only."
        },
        { requestId }
      );
      const transcription = await gateway.transcribe(
        { audio, language: "zh-CN" },
        { requestId }
      );
      const cutout = await gateway.removeBackground({ image }, { requestId });
      const scenes = await gateway.generateScenes(
        {
          prompt: "A clean ecommerce studio scene with soft daylight.",
          references: [image],
          count: 1
        },
        { requestId }
      );

      expect(prompt.text.length).toBeGreaterThan(0);
      expect(transcription.text.length).toBeGreaterThan(0);
      expect(cutout.artifact.byteLength).toBeGreaterThan(0);
      expect(scenes.artifacts).toHaveLength(1);
    },
    900_000
  );
});
