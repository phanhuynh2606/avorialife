-- M20: additive migration, no backfill. Migrate before starting event-aware services.
-- Recovery: roll back application/worker binaries and keep tables/ledger. Forward-fix data
-- with a new migration. Never drop event data or reverse converted Xu by deleting ledger rows.
-- CreateEnum
CREATE TYPE "EventScheduleStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'LIVE', 'ENDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "EventProgressState" AS ENUM ('ACTIVE', 'CLAIMED');

-- AlterEnum
ALTER TYPE "LedgerReason" ADD VALUE 'EVENT_CONVERT';

-- AlterTable
ALTER TABLE "mails" ADD COLUMN     "dedupe_key" TEXT;

-- CreateTable
CREATE TABLE "event_schedules" (
    "id" TEXT NOT NULL,
    "event_code" VARCHAR(64) NOT NULL,
    "status" "EventScheduleStatus" NOT NULL DEFAULT 'DRAFT',
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "claim_ends_at" TIMESTAMP(3) NOT NULL,
    "enabled_components" JSONB NOT NULL,
    "community_goal_targets" JSONB NOT NULL,
    "config_override" JSONB,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "currency_definitions" (
    "code" VARCHAR(64) NOT NULL,
    "name" TEXT NOT NULL,
    "event_code" VARCHAR(64) NOT NULL,
    "convert_rate_xu" INTEGER NOT NULL DEFAULT 2,
    "convert_cap_xu" INTEGER NOT NULL DEFAULT 500,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "currency_definitions_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "player_currencies" (
    "player_id" TEXT NOT NULL,
    "currency_code" VARCHAR(64) NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_currencies_pkey" PRIMARY KEY ("player_id","currency_code")
);

-- CreateTable
CREATE TABLE "event_progress" (
    "player_id" TEXT NOT NULL,
    "schedule_id" TEXT NOT NULL,
    "quest_code" VARCHAR(64) NOT NULL,
    "period_key" VARCHAR(16) NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "state" "EventProgressState" NOT NULL DEFAULT 'ACTIVE',
    "claimed_at" TIMESTAMP(3),

    CONSTRAINT "event_progress_pkey" PRIMARY KEY ("player_id","schedule_id","quest_code","period_key")
);

-- CreateTable
CREATE TABLE "community_goals" (
    "schedule_id" TEXT NOT NULL,
    "metric_code" VARCHAR(64) NOT NULL,
    "current_value" BIGINT NOT NULL DEFAULT 0,
    "milestone_1_sent_at" TIMESTAMP(3),
    "milestone_2_sent_at" TIMESTAMP(3),
    "milestone_3_sent_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "community_goals_pkey" PRIMARY KEY ("schedule_id")
);

-- CreateTable
CREATE TABLE "community_goal_contributions" (
    "schedule_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "total_contributed" INTEGER NOT NULL DEFAULT 0,
    "contributed_today" INTEGER NOT NULL DEFAULT 0,
    "contribution_day" TIMESTAMP(3) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "community_goal_contributions_pkey" PRIMARY KEY ("schedule_id","player_id")
);

-- CreateTable
CREATE TABLE "event_mutations" (
    "player_id" TEXT NOT NULL,
    "schedule_id" TEXT NOT NULL,
    "operation" VARCHAR(16) NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "result" JSONB NOT NULL,

    CONSTRAINT "event_mutations_pkey" PRIMARY KEY ("player_id","schedule_id","operation","key")
);

-- CreateTable
CREATE TABLE "shop_offers" (
    "id" TEXT NOT NULL,
    "shop_code" VARCHAR(64) NOT NULL,
    "item_definition_id" TEXT NOT NULL,
    "currency" VARCHAR(64) NOT NULL,
    "price" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "event_code" VARCHAR(64),
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "per_player_limit" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "shop_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_schedules_status_starts_at_idx" ON "event_schedules"("status", "starts_at");

-- CreateIndex
CREATE INDEX "event_schedules_status_claim_ends_at_idx" ON "event_schedules"("status", "claim_ends_at");

-- CreateIndex
CREATE UNIQUE INDEX "currency_definitions_event_code_key" ON "currency_definitions"("event_code");

-- CreateIndex
CREATE INDEX "player_currencies_currency_code_player_id_idx" ON "player_currencies"("currency_code", "player_id");

-- CreateIndex
CREATE INDEX "event_progress_schedule_id_idx" ON "event_progress"("schedule_id");

-- CreateIndex
CREATE INDEX "community_goal_contributions_player_id_idx" ON "community_goal_contributions"("player_id");

-- CreateIndex
CREATE INDEX "event_mutations_schedule_id_idx" ON "event_mutations"("schedule_id");

-- CreateIndex
CREATE INDEX "shop_offers_event_code_is_active_idx" ON "shop_offers"("event_code", "is_active");

-- CreateIndex
CREATE INDEX "shop_offers_item_definition_id_idx" ON "shop_offers"("item_definition_id");

-- CreateIndex
CREATE UNIQUE INDEX "mails_dedupe_key_key" ON "mails"("dedupe_key");

-- AddForeignKey
ALTER TABLE "player_currencies" ADD CONSTRAINT "player_currencies_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_currencies" ADD CONSTRAINT "player_currencies_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currency_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_progress" ADD CONSTRAINT "event_progress_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_progress" ADD CONSTRAINT "event_progress_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "event_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_goals" ADD CONSTRAINT "community_goals_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "event_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_goal_contributions" ADD CONSTRAINT "community_goal_contributions_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "event_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_goal_contributions" ADD CONSTRAINT "community_goal_contributions_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_mutations" ADD CONSTRAINT "event_mutations_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_mutations" ADD CONSTRAINT "event_mutations_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "event_schedules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_offers" ADD CONSTRAINT "shop_offers_item_definition_id_fkey" FOREIGN KEY ("item_definition_id") REFERENCES "item_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Vé gắn với event_code, nên hai lịch cùng loại không thể cùng giữ số dư chưa quyết toán.
CREATE UNIQUE INDEX "event_schedules_one_open_run" ON "event_schedules" ("event_code")
    WHERE "status" IN ('LIVE', 'ENDED');
CREATE INDEX "player_currencies_unconverted_idx" ON "player_currencies" ("currency_code", "player_id")
    WHERE "balance" > 0;

ALTER TABLE "event_schedules" ADD CONSTRAINT "event_schedules_dates_check"
    CHECK ("starts_at" < "ends_at" AND "ends_at" <= "claim_ends_at");
ALTER TABLE "currency_definitions" ADD CONSTRAINT "currency_definitions_rates_check"
    CHECK ("convert_rate_xu" > 0 AND "convert_cap_xu" > 0);
ALTER TABLE "player_currencies" ADD CONSTRAINT "player_currencies_balance_check"
    CHECK ("balance" >= 0);
ALTER TABLE "event_progress" ADD CONSTRAINT "event_progress_values_check"
    CHECK ("progress" >= 0 AND (("state" = 'CLAIMED') = ("claimed_at" IS NOT NULL)));
ALTER TABLE "community_goals" ADD CONSTRAINT "community_goals_total_check"
    CHECK ("current_value" >= 0);
ALTER TABLE "community_goal_contributions" ADD CONSTRAINT "community_goal_contributions_totals_check"
    CHECK ("total_contributed" >= "contributed_today" AND "contributed_today" >= 0);
ALTER TABLE "shop_offers" ADD CONSTRAINT "shop_offers_values_check"
    CHECK ("price" > 0 AND "quantity" > 0 AND ("per_player_limit" IS NULL OR "per_player_limit" > 0)
        AND ("starts_at" IS NULL OR "ends_at" IS NULL OR "starts_at" < "ends_at"));
