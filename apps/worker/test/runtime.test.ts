import { describe, expect, it, vi } from "vitest";
import {
  runWorker,
  type WorkerRuntime,
  type WorkerSignal
} from "../src/index.js";

type Deferred<T> = {
  promise: Promise<T>;
  resolve(value: T): void;
};

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

describe("Worker runtime", () => {
  it("waits for a signal and shuts down once", async () => {
    const started = createDeferred<void>();
    const receivedSignal = createDeferred<WorkerSignal>();
    const shutdown = vi.fn<WorkerRuntime["shutdown"]>(async () => undefined);
    const runtime: WorkerRuntime = {
      async start() {
        started.resolve();
      },
      shutdown
    };
    let settled = false;
    const running = runWorker(runtime, () => receivedSignal.promise).then(() => {
      settled = true;
    });

    await started.promise;
    expect(settled).toBe(false);
    expect(shutdown).not.toHaveBeenCalled();

    receivedSignal.resolve("SIGTERM");
    await running;

    expect(shutdown).toHaveBeenCalledTimes(1);
    expect(shutdown).toHaveBeenCalledWith("SIGTERM");
  });

  it("shuts down once when startup fails", async () => {
    const failure = new Error("startup failed");
    const shutdown = vi.fn<WorkerRuntime["shutdown"]>(async () => undefined);
    const runtime: WorkerRuntime = {
      start: vi.fn(async () => {
        throw failure;
      }),
      shutdown
    };

    await expect(runWorker(runtime, () => Promise.resolve("SIGINT"))).rejects.toBe(
      failure
    );

    expect(shutdown).toHaveBeenCalledTimes(1);
    expect(shutdown).toHaveBeenCalledWith("startup-failure");
  });

  it("uses a signal received during startup", async () => {
    const startup = createDeferred<void>();
    const receivedSignal = createDeferred<WorkerSignal>();
    const shutdown = vi.fn<WorkerRuntime["shutdown"]>(async () => undefined);
    const runtime: WorkerRuntime = {
      start: () => startup.promise,
      shutdown
    };
    const running = runWorker(runtime, () => receivedSignal.promise);

    receivedSignal.resolve("SIGINT");
    await Promise.resolve();

    expect(shutdown).not.toHaveBeenCalled();

    startup.resolve();
    await running;

    expect(shutdown).toHaveBeenCalledTimes(1);
    expect(shutdown).toHaveBeenCalledWith("SIGINT");
  });
});
