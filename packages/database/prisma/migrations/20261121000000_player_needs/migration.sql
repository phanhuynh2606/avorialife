-- No bụng + Tâm trạng cho Player (Notion 28.6 mục 9b); chỉ thêm cột có mặc định, người chơi cũ bắt đầu đầy
ALTER TABLE "players"
  ADD COLUMN IF NOT EXISTS "hunger" DOUBLE PRECISION NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS "mood" DOUBLE PRECISION NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS "needs_day" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "mood_drop_today" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "mood_gains" JSONB NOT NULL DEFAULT '{}';
