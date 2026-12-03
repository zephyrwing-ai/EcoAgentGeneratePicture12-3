CREATE TABLE "worker_heartbeats" (
  "id" TEXT NOT NULL,
  "instance_id" TEXT NOT NULL,
  "build_version" TEXT NOT NULL,
  "started_at" TIMESTAMP(3) NOT NULL,
  "last_heartbeat_at" TIMESTAMP(3) NOT NULL,
  "stopped_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "worker_heartbeats_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "worker_heartbeats_instance_id_key"
  ON "worker_heartbeats"("instance_id");

CREATE INDEX "worker_heartbeats_last_heartbeat_at_idx"
  ON "worker_heartbeats"("last_heartbeat_at");
