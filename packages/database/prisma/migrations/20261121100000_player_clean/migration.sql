-- Thanh Sạch sẽ (đợt 2, Notion 28.6 mục 9b); có mặc định nên người chơi cũ bắt đầu sạch
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "clean" DOUBLE PRECISION NOT NULL DEFAULT 100;
