-- CreateEnum
CREATE TYPE "GuildRole" AS ENUM ('LEADER', 'OFFICER', 'MEMBER');

-- CreateEnum
CREATE TYPE "GuildPeriod" AS ENUM ('weekly', 'monthly');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'GUILD_CREATE';
ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'GUILD_DONATE';
ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'GUILD_REWARD';

-- AlterTable
ALTER TABLE "players" ADD COLUMN     "guild_left_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "guilds" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(24) NOT NULL,
    "name_key" VARCHAR(72) NOT NULL,
    "tag" VARCHAR(5) NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "fund_xu" BIGINT NOT NULL DEFAULT 0,
    "badge" VARCHAR(16),
    "badge_period" VARCHAR(8),
    "title_code" TEXT,
    "title_name" TEXT,
    "title_period" VARCHAR(8),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guilds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guild_members" (
    "guild_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "role" "GuildRole" NOT NULL DEFAULT 'MEMBER',
    "points" BIGINT NOT NULL DEFAULT 0,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guild_members_pkey" PRIMARY KEY ("player_id")
);

-- CreateTable
CREATE TABLE "guild_applications" (
    "guild_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guild_applications_pkey" PRIMARY KEY ("guild_id","player_id")
);

-- CreateTable
CREATE TABLE "guild_daily" (
    "player_id" TEXT NOT NULL,
    "day_key" VARCHAR(10) NOT NULL,
    "donated_xu" INTEGER NOT NULL DEFAULT 0,
    "care_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "guild_daily_pkey" PRIMARY KEY ("player_id","day_key")
);

-- CreateTable
CREATE TABLE "guild_farm_plots" (
    "id" TEXT NOT NULL,
    "guild_id" TEXT NOT NULL,
    "slot" INTEGER NOT NULL,
    "crop_code" TEXT,
    "config_version" INTEGER,
    "ready_at" TIMESTAMP(3),
    "harvest_seq" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "guild_farm_plots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guild_crop_contributions" (
    "plot_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "points" BIGINT NOT NULL,

    CONSTRAINT "guild_crop_contributions_pkey" PRIMARY KEY ("plot_id","player_id")
);

-- CreateTable
CREATE TABLE "guild_scores" (
    "guild_id" TEXT NOT NULL,
    "period" "GuildPeriod" NOT NULL,
    "period_key" VARCHAR(8) NOT NULL,
    "points" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "guild_scores_pkey" PRIMARY KEY ("guild_id","period","period_key")
);

-- CreateTable
CREATE TABLE "guild_awards" (
    "id" TEXT NOT NULL,
    "guild_id" TEXT NOT NULL,
    "period" "GuildPeriod" NOT NULL,
    "period_key" VARCHAR(8) NOT NULL,
    "rank" INTEGER NOT NULL,
    "fund_xu" INTEGER NOT NULL,
    "badge" TEXT,
    "title_code" TEXT,
    "title_name" TEXT,
    "claimed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guild_awards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guild_award_recipients" (
    "award_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,

    CONSTRAINT "guild_award_recipients_pkey" PRIMARY KEY ("award_id","player_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "guilds_name_key_key" ON "guilds"("name_key");

-- CreateIndex
CREATE UNIQUE INDEX "guilds_tag_key" ON "guilds"("tag");

-- CreateIndex
CREATE INDEX "guild_members_guild_id_joined_at_idx" ON "guild_members"("guild_id", "joined_at");

-- CreateIndex
CREATE INDEX "guild_applications_player_id_idx" ON "guild_applications"("player_id");

-- CreateIndex
CREATE UNIQUE INDEX "guild_farm_plots_guild_id_slot_key" ON "guild_farm_plots"("guild_id", "slot");

-- CreateIndex
CREATE INDEX "guild_crop_contributions_player_id_idx" ON "guild_crop_contributions"("player_id");

-- CreateIndex
CREATE INDEX "guild_scores_period_period_key_points_guild_id_idx" ON "guild_scores"("period", "period_key", "points" DESC, "guild_id");

-- CreateIndex
CREATE UNIQUE INDEX "guild_awards_guild_id_period_period_key_key" ON "guild_awards"("guild_id", "period", "period_key");

-- CreateIndex
CREATE INDEX "guild_award_recipients_player_id_idx" ON "guild_award_recipients"("player_id");

-- AddForeignKey
ALTER TABLE "guild_members" ADD CONSTRAINT "guild_members_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_members" ADD CONSTRAINT "guild_members_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_applications" ADD CONSTRAINT "guild_applications_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_applications" ADD CONSTRAINT "guild_applications_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_daily" ADD CONSTRAINT "guild_daily_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_farm_plots" ADD CONSTRAINT "guild_farm_plots_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_crop_contributions" ADD CONSTRAINT "guild_crop_contributions_plot_id_fkey" FOREIGN KEY ("plot_id") REFERENCES "guild_farm_plots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_crop_contributions" ADD CONSTRAINT "guild_crop_contributions_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_scores" ADD CONSTRAINT "guild_scores_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_awards" ADD CONSTRAINT "guild_awards_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_award_recipients" ADD CONSTRAINT "guild_award_recipients_award_id_fkey" FOREIGN KEY ("award_id") REFERENCES "guild_awards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guild_award_recipients" ADD CONSTRAINT "guild_award_recipients_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
