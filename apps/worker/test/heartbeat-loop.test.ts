import { describe, expect, it } from "vitest";
import type {
  StartHeartbeatInput,
  WorkerHeartbeatRecord,
  WorkerHeartbeatStore
} from "@eco/db";
import {
  HeartbeatLoop,
  type HeartbeatScheduler
} from "../src/heartbeat-loop.js";
import type { WorkerLogger } from "../src/logger.js";

type Deferred = {
  promise: Promise<void>;
  resolve(): void;
};

function createDeferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

class FakeStore implements WorkerHeartbeatStore {
  readonly started: StartHeartbeatInput[] = [];
  readonly pulses: Date[] = [];
  readonly stops: Date[] = [];
  #startBlock: Promise<void> | undefined;
  #pulseBlock: Promise<void> | undefined;
  #nextPulseError: Error | undefined;

  async start(input: StartHeartbeatInput): Promise<WorkerHeartbeatRecord> {
    this.started.push(input);

    const block = this.#startBlock;
    this.#startBlock = undefined;
    await block;

    return this.createRecord(input.startedAt, null);
  }

  async pulse(_instanceId: string, heartbeatAt: Date): Promise<WorkerHeartbeatRecord> {
    this.pulses.push(heartbeatAt);

    const error = this.#nextPulseError;
    this.#nextPulseError = undefined;

    if (error !== undefined) {
      throw error;
    }

    const block = this.#pulseBlock;
    this.#pulseBlock = undefined;
    await block;

    return this.createRecord(heartbeatAt, null);
  }

  async stop(_instanceId: string, stoppedAt: Date): Promise<WorkerHeartbeatRecord> {
    this.stops.push(stoppedAt);
    return this.createRecord(stoppedAt, stoppedAt);
  }

  async latest(): Promise<WorkerHeartbeatRecord | null> {
    return null;
  }

  blockNextStart(): Deferred {
    const deferred = createDeferred();
    this.#startBlock = deferred.promise;
    return deferred;
  }

  blockNextPulse(): Deferred {
    const deferred = createDeferred();
    this.#pulseBlock = deferred.promise;
    return deferred;
  }

  failNextPulse(error: Error): void {
    this.#nextPulseError = error;
  }

  private createRecord(at: Date, stoppedAt: Date | null): WorkerHeartbeatRecord {
    return {
      id: "heartbeat_1",
      instanceId: "worker_test",
      buildVersion: "test",
      startedAt: at,
      lastHeartbeatAt: at,
      stoppedAt
    };
  }
}

type ScheduledTask = {
  delayMs: number;
  task: () => Promise<void>;
  status: "pending" | "canceled" | "fired";
};

class FakeScheduler implements HeartbeatScheduler {
  readonly #tasks: ScheduledTask[] = [];

  schedule(delayMs: number, task: () => Promise<void>): () => void {
    const scheduled: ScheduledTask = {
      delayMs,
      task,
      status: "pending"
    };

    this.#tasks.push(scheduled);

    return () => {
      if (scheduled.status === "pending") {
        scheduled.status = "canceled";
      }
    };
  }

  get pendingCount(): number {
    return this.#tasks.filter((task) => task.status === "pending").length;
  }

  delays(): number[] {
    return this.#tasks.map((task) => task.delayMs);
  }

  async fireNext(options: { includeCanceled?: boolean } = {}): Promise<void> {
    const scheduled = this.#tasks.find(
      (task) =>
        task.status === "pending" ||
        (options.includeCanceled === true && task.status === "canceled")
    );

    if (scheduled === undefined) {
      throw new Error("no scheduled heartbeat");
    }

    scheduled.status = "fired";
    await scheduled.task();
  }
}

function createLogger() {
  const errors: Array<{
    event: string;
    fields: Record<string, unknown> | undefined;
  }> = [];

  const logger: WorkerLogger = {
    info: () => undefined,
    warn: () => undefined,
    error: (event, fields) => {
      errors.push({ event, fields });
    }
  };

  return { errors, logger };
}

const defaultClock = {
  now: () => new Date("2026-12-03T09:00:00.000Z")
};

describe("HeartbeatLoop", () => {
  it("records lifecycle transitions and heartbeats", async () => {
    const store = new FakeStore();
    const scheduler = new FakeScheduler();
    const { logger } = createLogger();
    const times = [
      new Date("2026-12-03T09:00:00.000Z"),
      new Date("2026-12-03T09:00:15.000Z"),
      new Date("2026-12-03T09:00:20.000Z")
    ];
    const clock = {
      now: () => {
        const next = times.shift();
        if (next === undefined) {
          throw new Error("unexpected clock call");
        }
        return next;
      }
    };
    const loop = new HeartbeatLoop({
      store,
      instanceId: "worker_test",
      buildVersion: "test",
      intervalMs: 3_600_000,
      logger,
      clock,
      scheduler
    });

    await loop.start();
    await loop.recordHeartbeat();
    await loop.stop();

    expect(store.started[0]?.instanceId).toBe("worker_test");
    expect(store.pulses).toHaveLength(1);
    expect(store.stops).toHaveLength(1);
    expect(scheduler.pendingCount).toBe(0);
  });

  it("fires the first automatic heartbeat from the scheduler", async () => {
    const store = new FakeStore();
    const scheduler = new FakeScheduler();
    const { logger } = createLogger();
    const loop = new HeartbeatLoop({
      store,
      instanceId: "worker_test",
      buildVersion: "test",
      intervalMs: 250,
      logger,
      clock: defaultClock,
      scheduler
    });

    await loop.start();

    expect(scheduler.delays()).toEqual([250]);
    expect(store.pulses).toHaveLength(0);

    await scheduler.fireNext();

    expect(store.pulses).toHaveLength(1);
    expect(scheduler.pendingCount).toBe(1);

    await loop.stop();
  });

  it("ignores late timer callbacks and direct heartbeats after stop", async () => {
    const store = new FakeStore();
    const scheduler = new FakeScheduler();
    const { logger } = createLogger();
    const loop = new HeartbeatLoop({
      store,
      instanceId: "worker_test",
      buildVersion: "test",
      intervalMs: 250,
      logger,
      clock: defaultClock,
      scheduler
    });

    await loop.recordHeartbeat();
    await loop.start();
    await loop.stop();

    await scheduler.fireNext({ includeCanceled: true });
    await loop.recordHeartbeat();
    await loop.start();

    expect(store.started).toHaveLength(1);
    expect(store.pulses).toHaveLength(0);
    expect(store.stops).toHaveLength(1);
    expect(scheduler.pendingCount).toBe(0);
  });

  it("waits for an in-flight heartbeat before persisting stop", async () => {
    const store = new FakeStore();
    const scheduler = new FakeScheduler();
    const { logger } = createLogger();
    const pulseBlock = store.blockNextPulse();
    const loop = new HeartbeatLoop({
      store,
      instanceId: "worker_test",
      buildVersion: "test",
      intervalMs: 250,
      logger,
      clock: defaultClock,
      scheduler
    });

    await loop.start();
    const heartbeat = loop.recordHeartbeat();
    await Promise.resolve();

    let stopSettled = false;
    const stopping = loop.stop().then(() => {
      stopSettled = true;
    });
    await Promise.resolve();

    expect(store.pulses).toHaveLength(1);
    expect(store.stops).toHaveLength(0);
    expect(stopSettled).toBe(false);

    pulseBlock.resolve();
    await Promise.all([heartbeat, stopping]);

    expect(store.stops).toHaveLength(1);
    expect(stopSettled).toBe(true);
    expect(scheduler.pendingCount).toBe(0);
  });

  it("serializes concurrent start and stop around startup", async () => {
    const store = new FakeStore();
    const scheduler = new FakeScheduler();
    const { logger } = createLogger();
    const startBlock = store.blockNextStart();
    const loop = new HeartbeatLoop({
      store,
      instanceId: "worker_test",
      buildVersion: "test",
      intervalMs: 250,
      logger,
      clock: defaultClock,
      scheduler
    });

    const starting = loop.start();
    const duplicateStart = loop.start();
    const stopping = loop.stop();
    let stopSettled = false;
    void stopping.then(() => {
      stopSettled = true;
    });

    await Promise.resolve();

    expect(duplicateStart).toBe(starting);
    expect(store.started).toHaveLength(1);
    expect(store.stops).toHaveLength(0);
    expect(stopSettled).toBe(false);

    startBlock.resolve();
    await Promise.all([starting, duplicateStart, stopping]);

    expect(store.started).toHaveLength(1);
    expect(store.stops).toHaveLength(1);
    expect(store.pulses).toHaveLength(0);
    expect(scheduler.pendingCount).toBe(0);
  });

  it("logs a failed pulse and schedules the next heartbeat", async () => {
    const store = new FakeStore();
    const scheduler = new FakeScheduler();
    const { errors, logger } = createLogger();
    const loop = new HeartbeatLoop({
      store,
      instanceId: "worker_test",
      buildVersion: "test",
      intervalMs: 250,
      logger,
      clock: defaultClock,
      scheduler
    });
    store.failNextPulse(new Error("database unavailable"));

    await loop.start();
    await scheduler.fireNext();

    expect(store.pulses).toHaveLength(1);
    expect(errors[0]?.event).toBe("worker.heartbeat.failed");
    expect(scheduler.pendingCount).toBe(1);

    await scheduler.fireNext();

    expect(store.pulses).toHaveLength(2);
    expect(scheduler.pendingCount).toBe(1);

    await loop.stop();
  });
});
