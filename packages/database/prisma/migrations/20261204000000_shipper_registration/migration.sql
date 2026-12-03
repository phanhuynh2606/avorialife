-- Shipper 2.0 (S2-03): đăng ký nghề, đồ nghề, 3 hạng tài xế, bằng lái
ALTER TYPE "LedgerReason" ADD VALUE 'SHIPPER_REGISTRATION';

ALTER TABLE "players" ADD COLUMN "driving_licenses" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "shipper_profiles"
  ADD COLUMN "registered_at" TIMESTAMP(3),
  ADD COLUMN "gear_issued_at" TIMESTAMP(3),
  ADD COLUMN "tutorial_step" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "vehicle_class" TEXT NOT NULL DEFAULT 'BIKE',
  ADD COLUMN "completed_total" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "rating_sum" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "rating_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "paused_at" TIMESTAMP(3);
