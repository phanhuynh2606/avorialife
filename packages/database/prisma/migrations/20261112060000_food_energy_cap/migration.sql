-- Trần Thể lực từ ăn 200/ngày + tiêu hóa (PD-01, ADR-031). Chỉ thêm cột.
ALTER TABLE "players" ADD COLUMN "food_energy_today" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "players" ADD COLUMN "food_energy_reset_at" TIMESTAMP(3);
ALTER TABLE "players" ADD COLUMN "digest_until" TIMESTAMP(3);
