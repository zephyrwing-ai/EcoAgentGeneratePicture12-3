import { writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { createProviderGateway } from "../../packages/providers/dist/index.js";

const mode = process.env.MODE ?? "mock";
const arkApiKey = process.env.ARK_API_KEY;
const promptModel = process.env.ARK_PROMPT_MODEL ?? "doubao-seed-2-1-lite-260915";
const imageModel = process.env.ARK_IMAGE_MODEL ?? "doubao-seedream-5-0-flash-260915";
const arkBaseUrl =
  process.env.ARK_BASE_URL ?? "https://ark.cn-beijing.volces.com/api/v3";

if (mode === "volcengine" && (arkApiKey === undefined || arkApiKey.trim() === "")) {
  console.error("MODE=volcengine requires ARK_API_KEY");
  process.exit(2);
}

class MemoryStore {
  #objects = new Map();

  async ensureBucket() {}

  async probe() {
    return { state: "up", latencyMs: 0, detail: "in-memory store" };
  }

  async putObject(objectKey, body, contentType) {
    this.#objects.set(objectKey, { body: Buffer.from(body), contentType });
    return {
      bucket: "memory",
      objectKey,
      byteLength: body.byteLength,
      contentType
    };
  }

  async getObject(objectKey) {
    const entry = this.#objects.get(objectKey);
    if (entry === undefined) throw new Error(`missing object ${objectKey}`);
    return Readable.from(entry.body);
  }

  async statObject(objectKey) {
    const entry = this.#objects.get(objectKey);
    if (entry === undefined) return null;
    return {
      bucket: "memory",
      objectKey,
      byteLength: entry.body.byteLength,
      contentType: entry.contentType
    };
  }

  async readObject(objectKey) {
    const entry = this.#objects.get(objectKey);
    if (entry === undefined) throw new Error(`missing object ${objectKey}`);
    return entry.body;
  }

  async removeObject(objectKey) {
    this.#objects.delete(objectKey);
  }
}

const storage = new MemoryStore();
const gateway = createProviderGateway({
  settings: {
    mode,
    keys: {
      ark: arkApiKey,
      mediaKit: mode === "volcengine" ? "unused-for-text-and-image" : undefined,
      speech: mode === "volcengine" ? "unused-for-text-and-image" : undefined
    },
    arkBaseUrl,
    promptModel,
    imageModel,
    asrResourceId: process.env.VOLC_ASR_RESOURCE_ID ?? "volc.bigasr.auc_turbo",
    inputStaging: "tos",
    tos:
      mode === "volcengine"
        ? {
            endpoint: "https://tos-unused.invalid",
            region: "cn-beijing",
            bucket: "unused",
            accessKey: "unused",
            secretKey: "unused"
          }
        : undefined,
    requestTimeoutMs: 180_000
  },
  storage
});

const requestId = `connect_${Date.now()}`;

try {
  console.log(`mode=${mode} promptModel=${promptModel} imageModel=${imageModel}`);

  const prompt = await gateway.extractPrompt(
    {
      task: "prompt_plan",
      facts: {
        name: "晨野 12L 保温午餐包",
        capacity: "12L",
        insulation: "6h"
      },
      transcript: "",
      userMessage: "生成一张冬日通勤场景的干净电商主图，主体占画面一半。"
    },
    { requestId }
  );

  console.log(`prompt.model=${prompt.model}`);
  console.log(`prompt.text=${prompt.text.slice(0, 300).replaceAll("\n", " ")}`);

  const scenes = await gateway.generateScenes(
    {
      prompt: `商品为晨野 12L 保温午餐包。${prompt.text.slice(0, 1_500)}`,
      references: [],
      count: 1
    },
    { requestId }
  );

  const artifact = scenes.artifacts[0];
  if (artifact === undefined) {
    console.error(JSON.stringify({ failures: scenes.failures }, null, 2));
    process.exit(1);
  }

  const bytes = await storage.readObject(artifact.objectKey);
  await writeFile(new URL("./out.png", import.meta.url), bytes);

  console.log(
    JSON.stringify(
      {
        artifact,
        bytes: bytes.byteLength,
        failures: scenes.failures
      },
      null,
      2
    )
  );
} catch (error) {
  console.error(
    JSON.stringify(
      {
        name: error?.name,
        code: error?.code,
        message: error?.message
      },
      null,
      2
    )
  );
  process.exit(1);
}
