-- Phiếu Giải Trí, Quầy Đổi Quà, Emote mở khóa và mục tiêu chung tuần "Phố Sạch" (28.7, task 62).
-- Forward-only / non-destructive: mọi cột mới đều có DEFAULT, rollback không mất dữ liệu cũ.
ALTER TYPE "Currency" ADD VALUE IF NOT EXISTS 'TICKET';
ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'TICKET_REWARD';
ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'TICKET_REDEEM';
ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'CLEAN_STREET_REWARD';

ALTER TABLE "wallets" ADD COLUMN IF NOT EXISTS "tickets" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "unlocked_emotes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE IF NOT EXISTS "clean_street_contributions" (
    "week_key" VARCHAR(16) NOT NULL,
    "player_id" TEXT NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "claimed_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "clean_street_contributions_pkey" PRIMARY KEY ("week_key", "player_id"),
    CONSTRAINT "clean_street_contributions_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "clean_street_contributions_week_key_idx" ON "clean_street_contributions"("week_key");
