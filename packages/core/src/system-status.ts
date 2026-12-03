import {
  deriveOverallState,
  type ComponentState,
  type Readiness,
  type SystemComponent,
  type SystemComponents,
  type SystemStatus
} from "@eco/contracts";

export type ProbeResult = {
  state: Extract<ComponentState, "up" | "degraded" | "down">;
  detail?: string;
};

export type SystemProbe = () => Promise<ProbeResult>;

export type SystemProbeSet = {
  postgres: SystemProbe;
  objectStorage: SystemProbe;
  worker: SystemProbe;
};

type Clock = {
  now: () => Date;
};

const defaultClock: Clock = {
  now: () => new Date()
};

export class ProbeTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Probe exceeded ${timeoutMs}ms`);
    this.name = "ProbeTimeoutError";
  }
}

async function runProbe(probe: SystemProbe, timeoutMs: number): Promise<SystemComponent> {
  const startedAt = performance.now();
  const checkedAt = new Date().toISOString();
  let timer: NodeJS.Timeout | undefined;

  try {
    const result = await Promise.race([
      probe(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ProbeTimeoutError(timeoutMs)), timeoutMs);
        timer.unref();
      })
    ]);

    return {
      state: result.state,
      checkedAt,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      ...(result.detail === undefined ? {} : { detail: result.detail })
    };
  } catch (error) {
    return {
      state: "down",
      checkedAt,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      detail: error instanceof Error ? error.message.slice(0, 500) : "Unknown probe failure"
    };
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export class SystemStatusService {
  readonly #probes: SystemProbeSet;
  readonly #version: string;
  readonly #startedAt: string;
  readonly #probeTimeoutMs: number;
  readonly #clock: Clock;

  constructor(options: {
    probes: SystemProbeSet;
    version: string;
    startedAt?: string;
    probeTimeoutMs?: number;
    clock?: Clock;
  }) {
    this.#probes = options.probes;
    this.#version = options.version;
    this.#startedAt = options.startedAt ?? new Date().toISOString();
    this.#probeTimeoutMs = options.probeTimeoutMs ?? 2_000;
    this.#clock = options.clock ?? defaultClock;
  }

  async inspect(requestId: string): Promise<SystemStatus> {
    const components = await this.inspectComponents();
    const checkedAt = this.#clock.now().toISOString();

    return {
      status: deriveOverallState(components),
      service: "api",
      version: this.#version,
      startedAt: this.#startedAt,
      checkedAt,
      components,
      requestId
    };
  }

  async readiness(requestId: string): Promise<Readiness> {
    const components = await this.inspectComponents();
    const checkedAt = this.#clock.now().toISOString();

    return {
      ready:
        components.postgres.state === "up" &&
        components.objectStorage.state === "up",
      checkedAt,
      components,
      requestId
    };
  }

  private async inspectComponents(): Promise<SystemComponents> {
    const [postgres, objectStorage, worker] = await Promise.all([
      runProbe(this.#probes.postgres, this.#probeTimeoutMs),
      runProbe(this.#probes.objectStorage, this.#probeTimeoutMs),
      runProbe(this.#probes.worker, this.#probeTimeoutMs)
    ]);

    return {
      postgres,
      objectStorage,
      worker
    };
  }
}
