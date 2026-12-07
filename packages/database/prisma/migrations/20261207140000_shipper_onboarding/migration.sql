BEGIN;

ALTER TABLE "shipper_profiles"
  ADD COLUMN "mission_step" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "mission_streak" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "shipper_mission_step_range" CHECK ("mission_step" BETWEEN 1 AND 6),
  ADD CONSTRAINT "shipper_mission_streak_range" CHECK ("mission_streak" BETWEEN 0 AND 3);

ALTER TABLE "shipper_orders"
  ADD COLUMN "onboarding_mission" INTEGER,
  ADD CONSTRAINT "shipper_order_mission_range" CHECK ("onboarding_mission" BETWEEN 1 AND 5);

COMMIT;
