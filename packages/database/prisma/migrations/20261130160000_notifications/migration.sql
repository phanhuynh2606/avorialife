BEGIN;

CREATE TYPE "NotificationKind" AS ENUM ('CROP_READY', 'BUILD_DONE', 'EVENT_START', 'DOG_HUNGRY');
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP', 'WEB_PUSH');

CREATE TABLE "push_subscriptions" (
    "id" TEXT PRIMARY KEY,
    "player_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "notification_preferences" (
    "player_id" TEXT PRIMARY KEY REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "crops_ready" BOOLEAN NOT NULL DEFAULT true,
    "build_done" BOOLEAN NOT NULL DEFAULT true,
    "event_start" BOOLEAN NOT NULL DEFAULT true,
    "dog_hungry" BOOLEAN NOT NULL DEFAULT true,
    "quiet_hours_enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "notification_logs" (
    "id" TEXT PRIMARY KEY,
    "player_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "kind" "NotificationKind" NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "read_at" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");
CREATE INDEX "push_subscriptions_player_id_idx" ON "push_subscriptions"("player_id");
CREATE UNIQUE INDEX "notification_logs_dedupe_key_key" ON "notification_logs"("dedupe_key");
CREATE INDEX "notification_logs_player_id_kind_sent_at_idx" ON "notification_logs"("player_id", "kind", "sent_at");
CREATE INDEX "notification_logs_player_id_channel_sent_at_idx" ON "notification_logs"("player_id", "channel", "sent_at");

COMMIT;
