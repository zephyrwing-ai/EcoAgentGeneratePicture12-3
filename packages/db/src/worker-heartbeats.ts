import type { WorkerHeartbeat } from "@prisma/client";
import type { DatabaseClient } from "./index.js";

export type WorkerHeartbeatRecord = {
  id: string;
  instanceId: string;
  buildVersion: string;
  startedAt: Date;
  lastHeartbeatAt: Date;
  stoppedAt: Date | null;
};

export type StartHeartbeatInput = {
  instanceId: string;
  buildVersion: string;
  startedAt: Date;
};

export interface WorkerHeartbeatStore {
  start(input: StartHeartbeatInput): Promise<WorkerHeartbeatRecord>;
  pulse(instanceId: string, heartbeatAt: Date): Promise<WorkerHeartbeatRecord>;
  stop(instanceId: string, stoppedAt: Date): Promise<WorkerHeartbeatRecord>;
  latest(): Promise<WorkerHeartbeatRecord | null>;
}

function toRecord(record: WorkerHeartbeat): WorkerHeartbeatRecord {
  return {
    id: record.id,
    instanceId: record.instanceId,
    buildVersion: record.buildVersion,
    startedAt: record.startedAt,
    lastHeartbeatAt: record.lastHeartbeatAt,
    stoppedAt: record.stoppedAt
  };
}

export function createWorkerHeartbeatStore(
  database: DatabaseClient
): WorkerHeartbeatStore {
  return {
    async start(input) {
      const record = await database.workerHeartbeat.upsert({
        where: {
          instanceId: input.instanceId
        },
        create: {
          instanceId: input.instanceId,
          buildVersion: input.buildVersion,
          startedAt: input.startedAt,
          lastHeartbeatAt: input.startedAt
        },
        update: {
          buildVersion: input.buildVersion,
          startedAt: input.startedAt,
          lastHeartbeatAt: input.startedAt,
          stoppedAt: null
        }
      });

      return toRecord(record);
    },

    async pulse(instanceId, heartbeatAt) {
      const record = await database.workerHeartbeat.update({
        where: {
          instanceId
        },
        data: {
          lastHeartbeatAt: heartbeatAt,
          stoppedAt: null
        }
      });

      return toRecord(record);
    },

    async stop(instanceId, stoppedAt) {
      const record = await database.workerHeartbeat.update({
        where: {
          instanceId
        },
        data: {
          stoppedAt,
          lastHeartbeatAt: stoppedAt
        }
      });

      return toRecord(record);
    },

    async latest() {
      const record = await database.workerHeartbeat.findFirst({
        orderBy: {
          lastHeartbeatAt: "desc"
        }
      });

      return record === null ? null : toRecord(record);
    }
  };
}
