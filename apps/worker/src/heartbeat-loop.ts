import type { WorkerHeartbeatStore } from "@eco/db";
import type { WorkerLogger } from "./logger.js";

type LoopClock = {
  now(): Date;
};

export type HeartbeatScheduler = {
  schedule(delayMs: number, task: () => Promise<void>): () => void;
};

export type HeartbeatLoopOptions = {
  store: WorkerHeartbeatStore;
  instanceId: string;
  buildVersion: string;
  intervalMs: number;
  logger: WorkerLogger;
  clock?: LoopClock;
  scheduler?: HeartbeatScheduler;
};

type LoopState = "idle" | "starting" | "running" | "stopping" | "stopped";

const systemScheduler: HeartbeatScheduler = {
  schedule(delayMs, task) {
    const timer = setTimeout(() => {
      void task();
    }, delayMs);

    return () => clearTimeout(timer);
  }
};

export class HeartbeatLoop {
  readonly #store: WorkerHeartbeatStore;
  readonly #instanceId: string;
  readonly #buildVersion: string;
  readonly #intervalMs: number;
  readonly #logger: WorkerLogger;
  readonly #clock: LoopClock;
  readonly #scheduler: HeartbeatScheduler;
  #state: LoopState = "idle";
  #startPromise: Promise<void> = Promise.resolve();
  #stopPromise: Promise<void> = Promise.resolve();
  #cancelScheduled: (() => void) | undefined;
  #inFlight: Promise<void> | undefined;

  constructor(options: HeartbeatLoopOptions) {
    this.#store = options.store;
    this.#instanceId = options.instanceId;
    this.#buildVersion = options.buildVersion;
    this.#intervalMs = options.intervalMs;
    this.#logger = options.logger;
    this.#clock = options.clock ?? { now: () => new Date() };
    this.#scheduler = options.scheduler ?? systemScheduler;
  }

  start(): Promise<void> {
    if (this.#state === "starting") {
      return this.#startPromise;
    }

    if (this.#state !== "idle") {
      return Promise.resolve();
    }

    this.#startPromise = this.startLoop();
    return this.#startPromise;
  }

  async recordHeartbeat(): Promise<void> {
    if (this.#state !== "running") {
      return;
    }

    if (this.#inFlight !== undefined) {
      return this.#inFlight;
    }

    const inFlight = (async () => {
      try {
        await this.#store.pulse(this.#instanceId, this.#clock.now());
      } catch (error: unknown) {
        this.#logger.error("worker.heartbeat.failed", {
          instanceId: this.#instanceId,
          error
        });
      }
    })();

    this.#inFlight = inFlight;
    void inFlight.then(() => {
      if (this.#inFlight === inFlight) {
        this.#inFlight = undefined;
      }
    });

    return inFlight;
  }

  stop(): Promise<void> {
    if (this.#state === "stopping") {
      return this.#stopPromise;
    }

    if (this.#state === "stopped") {
      return Promise.resolve();
    }

    if (this.#state === "idle") {
      this.#state = "stopped";
      return Promise.resolve();
    }

    this.#stopPromise = this.stopLoop();
    return this.#stopPromise;
  }

  private async startLoop(): Promise<void> {
    this.#state = "starting";

    try {
      await this.#store.start({
        instanceId: this.#instanceId,
        buildVersion: this.#buildVersion,
        startedAt: this.#clock.now()
      });
    } catch (error: unknown) {
      if (this.#state === "starting") {
        this.#state = "idle";
      }

      throw error;
    }

    if (this.#state !== "starting") {
      return;
    }

    this.#state = "running";
    this.#logger.info("worker.heartbeat.started", {
      instanceId: this.#instanceId,
      intervalMs: this.#intervalMs
    });
    this.scheduleNext();
  }

  private async stopLoop(): Promise<void> {
    const wasStarting = this.#state === "starting";

    this.#state = "stopping";
    this.cancelScheduled();

    if (wasStarting) {
      try {
        await this.#startPromise;
      } catch {
        this.#state = "stopped";
        return;
      }
    }

    await this.#inFlight;
    await this.#store.stop(this.#instanceId, this.#clock.now());
    this.#state = "stopped";
    this.#logger.info("worker.heartbeat.stopped", {
      instanceId: this.#instanceId
    });
  }

  private scheduleNext(): void {
    if (this.#state !== "running") {
      return;
    }

    this.#cancelScheduled = this.#scheduler.schedule(this.#intervalMs, async () => {
      if (this.#state !== "running") {
        return;
      }

      await this.recordHeartbeat();

      if (this.#state === "running") {
        this.scheduleNext();
      }
    });
  }

  private cancelScheduled(): void {
    this.#cancelScheduled?.();
    this.#cancelScheduled = undefined;
  }
}
