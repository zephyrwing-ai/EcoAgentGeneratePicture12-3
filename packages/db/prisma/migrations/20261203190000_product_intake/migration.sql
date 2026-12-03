CREATE EXTENSION IF NOT EXISTS "citext";

CREATE TYPE "UserRole" AS ENUM ('user', 'admin');
CREATE TYPE "UserStatus" AS ENUM ('active', 'disabled');
CREATE TYPE "ProductShape" AS ENUM ('backpack', 'tote', 'generic');
CREATE TYPE "ProductStatus" AS ENUM ('draft', 'ready', 'archived');
CREATE TYPE "ProductFactSource" AS ENUM ('user', 'photo', 'voice', 'template', 'admin');
CREATE TYPE "ProductFactConfirmation" AS ENUM ('candidate', 'confirmed');
CREATE TYPE "ProductAssetKind" AS ENUM ('original', 'normalized', 'thumbnail', 'cutout');
CREATE TYPE "ProductAssetPurpose" AS ENUM (
  'front',
  'side',
  'back',
  'interior',
  'material',
  'zipper',
  'strap',
  'logo',
  'lifestyle',
  'detail'
);
CREATE TYPE "ProductQualityStatus" AS ENUM (
  'passed',
  'retake_suggested',
  'replace_required'
);
CREATE TYPE "RecordingStatus" AS ENUM (
  'uploaded',
  'normalizing',
  'transcribing',
  'ready',
  'failed'
);
CREATE TYPE "AuditTargetType" AS ENUM (
  'user',
  'product',
  'asset',
  'job',
  'output'
);
CREATE TYPE "AuditResult" AS ENUM ('success', 'failure');

CREATE TABLE "users" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "username" CITEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "password_hash" TEXT NOT NULL,
  "role" "UserRole" NOT NULL DEFAULT 'user',
  "status" "UserStatus" NOT NULL DEFAULT 'active',
  "must_change_password" BOOLEAN NOT NULL DEFAULT false,
  "password_expires_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

CREATE TABLE "sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "csrf_token_hash" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "revoked_at" TIMESTAMPTZ(3),
  CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");
CREATE INDEX "sessions_user_id_expires_at_idx"
  ON "sessions"("user_id", "expires_at");

CREATE TABLE "products" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "owner_user_id" UUID NOT NULL,
  "name" TEXT NOT NULL DEFAULT '',
  "shape" "ProductShape" NOT NULL DEFAULT 'generic',
  "status" "ProductStatus" NOT NULL DEFAULT 'draft',
  "category" TEXT NOT NULL DEFAULT 'insulated-bag',
  "brand" TEXT,
  "current_price_minor" BIGINT,
  "original_price_minor" BIGINT,
  "currency" CHAR(3) NOT NULL DEFAULT 'CNY',
  "target_platform" TEXT NOT NULL DEFAULT 'douyin',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "archived_at" TIMESTAMPTZ(3),
  CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "products_owner_user_id_updated_at_idx"
  ON "products"("owner_user_id", "updated_at" DESC);
CREATE INDEX "products_status_idx" ON "products"("status");

CREATE TABLE "product_fact_values" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "product_id" UUID NOT NULL,
  "field_key" TEXT NOT NULL,
  "value_json" JSONB NOT NULL,
  "source_type" "ProductFactSource" NOT NULL,
  "source_ref" TEXT,
  "confirmation_status" "ProductFactConfirmation" NOT NULL,
  "confirmed_by_user_id" UUID,
  "confirmed_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "product_fact_values_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "product_fact_values_product_id_field_key_key"
  ON "product_fact_values"("product_id", "field_key");
CREATE INDEX "product_fact_values_product_id_confirmation_status_idx"
  ON "product_fact_values"("product_id", "confirmation_status");

CREATE TABLE "product_assets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "product_id" UUID NOT NULL,
  "owner_user_id" UUID NOT NULL,
  "kind" "ProductAssetKind" NOT NULL,
  "purpose" "ProductAssetPurpose" NOT NULL,
  "source_asset_id" UUID,
  "object_key" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "byte_size" BIGINT NOT NULL,
  "checksum_sha256" TEXT NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "quality_status" "ProductQualityStatus" NOT NULL,
  "quality_issues" JSONB NOT NULL,
  "accepted_for_use" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(3),
  CONSTRAINT "product_assets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "product_assets_object_key_key"
  ON "product_assets"("object_key");
CREATE INDEX "product_assets_product_id_kind_deleted_at_idx"
  ON "product_assets"("product_id", "kind", "deleted_at");
CREATE INDEX "product_assets_owner_user_id_idx"
  ON "product_assets"("owner_user_id");

CREATE TABLE "voice_recordings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "owner_user_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "source_object_key" TEXT NOT NULL,
  "normalized_object_key" TEXT,
  "mime_type" TEXT NOT NULL,
  "byte_size" BIGINT NOT NULL,
  "duration_ms" INTEGER,
  "checksum_sha256" TEXT NOT NULL,
  "status" "RecordingStatus" NOT NULL DEFAULT 'uploaded',
  "error_code" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "voice_recordings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "voice_recordings_source_object_key_key"
  ON "voice_recordings"("source_object_key");
CREATE UNIQUE INDEX "voice_recordings_normalized_object_key_key"
  ON "voice_recordings"("normalized_object_key");
CREATE INDEX "voice_recordings_status_created_at_idx"
  ON "voice_recordings"("status", "created_at");
CREATE INDEX "voice_recordings_product_id_created_at_idx"
  ON "voice_recordings"("product_id", "created_at");

CREATE TABLE "voice_transcripts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "recording_id" UUID NOT NULL,
  "owner_user_id" UUID NOT NULL,
  "raw_text" TEXT NOT NULL,
  "edited_text" TEXT NOT NULL,
  "candidates_json" JSONB NOT NULL,
  "missing_fields_json" JSONB NOT NULL,
  "model" TEXT NOT NULL,
  "provider_request_id" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "voice_transcripts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "voice_transcripts_recording_id_key"
  ON "voice_transcripts"("recording_id");
CREATE INDEX "voice_transcripts_owner_user_id_created_at_idx"
  ON "voice_transcripts"("owner_user_id", "created_at");

CREATE TABLE "audit_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "actor_user_id" UUID,
  "action" TEXT NOT NULL,
  "target_type" "AuditTargetType" NOT NULL,
  "target_id" UUID NOT NULL,
  "result" "AuditResult" NOT NULL,
  "metadata_json" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_events_actor_user_id_created_at_idx"
  ON "audit_events"("actor_user_id", "created_at" DESC);
CREATE INDEX "audit_events_action_created_at_idx"
  ON "audit_events"("action", "created_at" DESC);
CREATE INDEX "audit_events_target_type_target_id_idx"
  ON "audit_events"("target_type", "target_id");

ALTER TABLE "sessions"
  ADD CONSTRAINT "sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "products"
  ADD CONSTRAINT "products_owner_user_id_fkey"
  FOREIGN KEY ("owner_user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "product_fact_values"
  ADD CONSTRAINT "product_fact_values_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "product_fact_values"
  ADD CONSTRAINT "product_fact_values_confirmed_by_user_id_fkey"
  FOREIGN KEY ("confirmed_by_user_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "product_assets"
  ADD CONSTRAINT "product_assets_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "product_assets"
  ADD CONSTRAINT "product_assets_owner_user_id_fkey"
  FOREIGN KEY ("owner_user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "product_assets"
  ADD CONSTRAINT "product_assets_source_asset_id_fkey"
  FOREIGN KEY ("source_asset_id") REFERENCES "product_assets"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "voice_recordings"
  ADD CONSTRAINT "voice_recordings_owner_user_id_fkey"
  FOREIGN KEY ("owner_user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "voice_recordings"
  ADD CONSTRAINT "voice_recordings_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "voice_transcripts"
  ADD CONSTRAINT "voice_transcripts_recording_id_fkey"
  FOREIGN KEY ("recording_id") REFERENCES "voice_recordings"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "voice_transcripts"
  ADD CONSTRAINT "voice_transcripts_owner_user_id_fkey"
  FOREIGN KEY ("owner_user_id") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "audit_events"
  ADD CONSTRAINT "audit_events_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
