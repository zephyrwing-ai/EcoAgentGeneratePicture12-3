import { describe, expect, it } from "vitest";
import type {
  StartHeartbeatInput,
  WorkerHeartbeatRecord,
  WorkerHeartbeatStore
} from "@eco/db";
import { HeartbeatLoop } from "../src/heartbeat-loop.js";
import type { WorkerLogger } from "../src/logger.js";

class FakeStore implements WorkerHeartbeatStore {
  readonly started: StartHeartbeatInput[] = [];
  readonly pulses: Date[] = [];
  readonly stops: Date[] = [];

  async start(input: StartHeartbeatInput): Promise<WorkerHeartbeatRecord> {
    this.started.push(input);
    return this.createRecord(input.startedAt, null);
  }

  async pulse(_instanceId: string, heartbeatAt: Date): Promise<WorkerHeartbeatRecord> {
    this.pulses.push(heartbeatAt);
    return this.createRecord(heartbeatAt, null);
  }

  async stop(_instanceId: string, stoppedAt: Date): Promise<WorkerHeartbeatRecord> {
    this.stops.push(stoppedAt);
    return this.createRecord(stoppedAt, stoppedAt);
  }

  async latest(): Promise<WorkerHeartbeatRecord | null> {
    return null;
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

const logger: WorkerLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined
};

describe("HeartbeatLoop", () => {
  it("records lifecycle transitions and heartbeats", async () => {
    const store = new FakeStore();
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
      clock
    });

    await loop.start();
    await loop.recordHeartbeat();
    await loop.stop();

    expect(store.started[0]?.instanceId).toBe("worker_test");
    expect(store.pulses).toHaveLength(1);
    expect(store.stops).toHaveLength(1);
  });
});
