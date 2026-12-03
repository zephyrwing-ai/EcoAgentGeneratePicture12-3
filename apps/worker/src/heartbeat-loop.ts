import type { WorkerHeartbeatStore } from "@eco/db";
import type { WorkerLogger } from "./logger.js";

type LoopClock = {
  now(): Date;
};

export type HeartbeatLoopOptions = {
  store: WorkerHeartbeatStore;
  instanceId: string;
  buildVersion: string;
  intervalMs: number;
  logger: WorkerLogger;
  clock?: LoopClock;
};

export class HeartbeatLoop {
  readonly #store: WorkerHeartbeatStore;
  readonly #instanceId: string;
  readonly #buildVersion: string;
  readonly #intervalMs: number;
  readonly #logger: WorkerLogger;
  readonly #clock: LoopClock;
  #timer: NodeJS.Timeout | undefined;
  #inFlight: Promise<void> | undefined;
  #running = false;

  constructor(options: HeartbeatLoopOptions) {
    this.#store = options.store;
    this.#instanceId = options.instanceId;
    this.#buildVersion = options.buildVersion;
    this.#intervalMs = options.intervalMs;
    this.#logger = options.logger;
    this.#clock = options.clock ?? { now: () => new Date() };
  }

  async start(): Promise<void> {
    if (this.#running) {
      return;
    }

    await this.#store.start({
      instanceId: this.#instanceId,
      buildVersion: this.#buildVersion,
      startedAt: this.#clock.now()
    });

    this.#running = true;
    this.#logger.info("worker.heartbeat.started", {
      instanceId: this.#instanceId,
      intervalMs: this.#intervalMs
    });
    this.schedule();
  }

  async recordHeartbeat(): Promise<void> {
    if (this.#inFlight !== undefined) {
      return this.#inFlight;
    }

    const inFlight = Promise.resolve()
      .then(() => this.#store.pulse(this.#instanceId, this.#clock.now()))
      .then(
        () => undefined,
        (error: unknown) => {
          this.#logger.error("worker.heartbeat.failed", {
            instanceId: this.#instanceId,
            error
          });
        }
      );

    this.#inFlight = inFlight;
    void inFlight.then(() => {
      if (this.#inFlight === inFlight) {
        this.#inFlight = undefined;
      }
    });

    return inFlight;
  }

  async stop(): Promise<void> {
    if (!this.#running) {
      return;
    }

    this.#running = false;

    if (this.#timer !== undefined) {
      clearTimeout(this.#timer);
      this.#timer = undefined;
    }

    await this.#inFlight;
    await this.#store.stop(this.#instanceId, this.#clock.now());
    this.#logger.info("worker.heartbeat.stopped", {
      instanceId: this.#instanceId
    });
  }

  private schedule(): void {
    if (!this.#running) {
      return;
    }

    this.#timer = setTimeout(() => {
      void this.recordHeartbeat().finally(() => this.schedule());
    }, this.#intervalMs);
    this.#timer.unref();
  }
}
