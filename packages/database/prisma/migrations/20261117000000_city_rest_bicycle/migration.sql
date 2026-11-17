-- Thêm mã sổ REST_BUY và cột nghỉ hồi Thể lực ×2, sở hữu xe đạp cho Player (task 55)
ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'REST_BUY';

ALTER TABLE "players"
  ADD COLUMN IF NOT EXISTS "rest_until" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rest_minutes_today" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "rest_day" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "bicycle_at" TIMESTAMP(3);
