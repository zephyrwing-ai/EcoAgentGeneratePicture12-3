import { z } from "zod";

export const componentStateSchema = z.enum(["up", "degraded", "down"]);
export type ComponentState = z.infer<typeof componentStateSchema>;

export const overallStateSchema = z.enum(["ok", "degraded", "down"]);
export type OverallState = z.infer<typeof overallStateSchema>;

export const systemComponentSchema = z.object({
  state: componentStateSchema,
  checkedAt: z.string().datetime({ offset: true }),
  latencyMs: z.number().int().nonnegative(),
  detail: z.string().max(500).optional()
});

export type SystemComponent = z.infer<typeof systemComponentSchema>;

export const systemComponentsSchema = z.object({
  postgres: systemComponentSchema,
  objectStorage: systemComponentSchema,
  worker: systemComponentSchema
});

export type SystemComponents = z.infer<typeof systemComponentsSchema>;

export const systemStatusSchema = z.object({
  status: overallStateSchema,
  service: z.literal("api"),
  version: z.string().min(1),
  startedAt: z.string().datetime({ offset: true }),
  checkedAt: z.string().datetime({ offset: true }),
  components: systemComponentsSchema,
  requestId: z.string().min(1)
});

export type SystemStatus = z.infer<typeof systemStatusSchema>;

export const readinessSchema = z.object({
  ready: z.boolean(),
  checkedAt: z.string().datetime({ offset: true }),
  components: systemComponentsSchema,
  requestId: z.string().min(1)
});

export type Readiness = z.infer<typeof readinessSchema>;

export const liveHealthSchema = z.object({
  status: z.literal("ok"),
  service: z.literal("api"),
  version: z.string().min(1),
  requestId: z.string().min(1),
  checkedAt: z.string().datetime({ offset: true })
});

export type LiveHealth = z.infer<typeof liveHealthSchema>;

export function deriveOverallState(
  components: Pick<SystemComponents, "postgres" | "objectStorage" | "worker">
): OverallState {
  if (components.postgres.state === "down" || components.objectStorage.state === "down") {
    return "down";
  }

  if (
    components.postgres.state === "degraded" ||
    components.objectStorage.state === "degraded" ||
    components.worker.state !== "up"
  ) {
    return "degraded";
  }

  return "ok";
}
