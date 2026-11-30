-- M22 is additive. M20 owns event_schedules and M17 already owns chat_banned_words.
-- Roll forward on failure. Keep these tables when rolling back the application to preserve ops history.
BEGIN;

CREATE TYPE "MaintenanceMode" AS ENUM ('WARN_ONLY', 'BLOCK_LOGIN');
CREATE TYPE "MailBroadcastStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

CREATE TABLE "announcements" (
    "id" TEXT PRIMARY KEY,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "announcements_time_check" CHECK ("starts_at" < "ends_at")
);
CREATE INDEX "announcements_enabled_starts_at_idx" ON "announcements" ("enabled", "starts_at");

CREATE TABLE "maintenance_windows" (
    "id" TEXT PRIMARY KEY,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "mode" "MaintenanceMode" NOT NULL,
    "message" TEXT NOT NULL,
    "cancelled_at" TIMESTAMP(3),
    "created_by" TEXT NOT NULL REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "maintenance_windows_time_check" CHECK ("starts_at" < "ends_at")
);
CREATE INDEX "maintenance_windows_cancelled_at_starts_at_idx" ON "maintenance_windows" ("cancelled_at", "starts_at");

CREATE TABLE "mail_broadcasts" (
    "id" TEXT PRIMARY KEY,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "target_filter" JSONB NOT NULL,
    "reward_xu" INTEGER NOT NULL DEFAULT 0,
    "reward_items" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "MailBroadcastStatus" NOT NULL DEFAULT 'PENDING',
    "total_recipients" INTEGER NOT NULL DEFAULT 0,
    "sent_count" INTEGER NOT NULL DEFAULT 0,
    "created_by" TEXT NOT NULL REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    CONSTRAINT "mail_broadcasts_filter_check" CHECK (jsonb_typeof("target_filter") = 'object'),
    CONSTRAINT "mail_broadcasts_reward_xu_check" CHECK ("reward_xu" BETWEEN 0 AND 1000),
    CONSTRAINT "mail_broadcasts_reward_items_check" CHECK (
      CASE WHEN jsonb_typeof("reward_items") = 'array' THEN jsonb_array_length("reward_items") <= 5 ELSE false END
    ),
    CONSTRAINT "mail_broadcasts_reason_check" CHECK (length(btrim("reason")) >= 5),
    CONSTRAINT "mail_broadcasts_counts_check" CHECK ("sent_count" BETWEEN 0 AND "total_recipients")
);
CREATE INDEX "mail_broadcasts_status_created_at_idx" ON "mail_broadcasts" ("status", "created_at");

-- Reuse the existing column names and data. Enforce the normalized key on all writers.
ALTER TABLE "chat_banned_words" ADD CONSTRAINT "chat_banned_words_normalized_check"
  CHECK (length("word") >= 2 AND "word" = lower(btrim("word"))) NOT VALID;

COMMIT;
