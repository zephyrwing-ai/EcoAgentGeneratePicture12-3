import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { pathToFileURL } from "node:url";
import { readWorkerConfig, type WorkerConfig } from "@eco/core";
import {
  createDatabaseClient,
  createProviderCallStore,
  createWorkerHeartbeatStore,
  PrismaProductStore,
  PrismaVoiceStore
} from "@eco/db";
import { createProviderGateway } from "@eco/providers";
import { MinioObjectStore } from "@eco/storage";
import { FfmpegAudioNormalizer } from "./audio-normalizer.js";
import { HeartbeatLoop } from "./heartbeat-loop.js";
import { workerLogger } from "./logger.js";
import { VoiceProcessingLoop } from "./voice-processing-loop.js";

export type WorkerSignal = "SIGINT" | "SIGTERM";
export type WorkerShutdownReason = WorkerSignal | "startup-failure";

const KEEP_ALIVE_INTERVAL_MS = 2 ** 30;

export type WorkerRuntime = {
  start(): Promise<void>;
  shutdown(reason: WorkerShutdownReason): Promise<void>;
};

function createWorkerRuntime(config: WorkerConfig): WorkerRuntime {
  const database = createDatabaseClient(config.databaseUrl);
  const store = createWorkerHeartbeatStore(database);
  const objectStorage = new MinioObjectStore(config.storage);
  const productStore = new PrismaProductStore(database);
  const voiceStore = new PrismaVoiceStore(database);
  const providerGateway = createProviderGateway({
    settings: config.provider,
    storage: objectStorage,
    observer: createProviderCallStore(database)
  });
  const instanceId = `${hostname()}:${process.pid}:${randomUUID()}`;
  const loop = new HeartbeatLoop({
    store,
    instanceId,
    buildVersion: config.version,
    intervalMs: config.heartbeatIntervalMs,
    logger: workerLogger
  });
  const voiceLoop = new VoiceProcessingLoop({
    voiceStore,
    productStore,
    storage: objectStorage,
    providerGateway,
    normalizer: new FfmpegAudioNormalizer(),
    logger: workerLogger
  });
  let shutdownPromise: Promise<void> | undefined;

  return {
    async start() {
      await objectStorage.ensureBucket();
      await loop.start();
      voiceLoop.start();
      workerLogger.info("worker.started", {
        instanceId,
        version: config.version,
        intervalMs: config.heartbeatIntervalMs,
        providerMode: providerGateway.mode,
        provider: providerGateway.provider
      });
    },

    shutdown(reason) {
      shutdownPromise ??= (async () => {
        workerLogger.info("worker.stopping", { reason, instanceId });

        try {
          await voiceLoop.stop();
          await loop.stop();
        } finally {
          await database.$disconnect();
        }
      })();

      return shutdownPromise;
    }
  };
}

export function waitForShutdownSignal(): Promise<WorkerSignal> {
  return new Promise((resolve) => {
    function finish(signal: WorkerSignal): void {
      process.off("SIGINT", onSigint);
      process.off("SIGTERM", onSigterm);
      resolve(signal);
    }

    function onSigint(): void {
      finish("SIGINT");
    }

    function onSigterm(): void {
      finish("SIGTERM");
    }

    process.once("SIGINT", onSigint);
    process.once("SIGTERM", onSigterm);
  });
}

export async function runWorker(
  runtime: WorkerRuntime,
  waitForSignal: () => Promise<WorkerSignal> = waitForShutdownSignal
): Promise<void> {
  const keepAlive = setInterval(() => undefined, KEEP_ALIVE_INTERVAL_MS);

  try {
    try {
      await runtime.start();
    } catch (error) {
      await runtime.shutdown("startup-failure");
      throw error;
    }

    const signal = await waitForSignal();
    await runtime.shutdown(signal);
  } finally {
    clearInterval(keepAlive);
  }
}

async function main(
  waitForSignal: () => Promise<WorkerSignal>
): Promise<void> {
  await runWorker(createWorkerRuntime(readWorkerConfig()), waitForSignal);
}

const entrypoint = process.argv[1];

if (entrypoint !== undefined && import.meta.url === pathToFileURL(entrypoint).href) {
  const shutdownSignal = waitForShutdownSignal();

  try {
    await main(() => shutdownSignal);
  } catch (error: unknown) {
    workerLogger.error("worker.runtime.failed", { error });
    process.exitCode = 1;
  }
}
