CREATE TABLE "provider_calls" (
  "id" TEXT NOT NULL,
  "owner_user_id" TEXT,
  "job_id" TEXT,
  "recording_id" TEXT,
  "kind" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "request_id" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "latency_ms" INTEGER NOT NULL,
  "input_units" INTEGER,
  "output_units" INTEGER,
  "normalized_error_code" TEXT,
  "raw_error_summary" VARCHAR(500),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finished_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "provider_calls_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "provider_calls_request_id_idx"
  ON "provider_calls"("request_id");

CREATE INDEX "provider_calls_job_id_idx"
  ON "provider_calls"("job_id");

CREATE INDEX "provider_calls_owner_user_id_created_at_idx"
  ON "provider_calls"("owner_user_id", "created_at");
