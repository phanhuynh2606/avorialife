-- Prisma đã gói cả file trong một transaction (không tự BEGIN/COMMIT, xem af35144)
CREATE TYPE "ShipperEndReason" AS ENUM (
  'DELIVERED', 'DRIVER_CANCELLED', 'CUSTOMER_NO_SHOW', 'CUSTOMER_REFUSED',
  'MERCHANT_CANCELLED', 'OFFER_TIMEOUT', 'DEADLINE_PASSED', 'MAINTENANCE', 'DISCONNECTED'
);

CREATE TABLE "shipper_shifts" (
  "id" TEXT PRIMARY KEY,
  "player_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "city_visit" TEXT NOT NULL,
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ended_at" TIMESTAMP(3),
  "completed_orders" INTEGER NOT NULL DEFAULT 0,
  "fare_xu" INTEGER NOT NULL DEFAULT 0,
  "tip_xu" INTEGER NOT NULL DEFAULT 0,
  "next_offer_at" TIMESTAMP(3),
  "report" JSONB
);

ALTER TABLE "shipper_orders"
  ADD COLUMN "end_reason" "ShipperEndReason",
  ADD COLUMN "shift_id" TEXT REFERENCES "shipper_shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "shipper_shifts_player_id_started_at_idx" ON "shipper_shifts" ("player_id", "started_at");
CREATE UNIQUE INDEX "shipper_shifts_one_open_per_player" ON "shipper_shifts" ("player_id") WHERE "ended_at" IS NULL;
CREATE INDEX "shipper_orders_shift_id_idx" ON "shipper_orders" ("shift_id");
CREATE UNIQUE INDEX "shipper_orders_one_offered_per_player" ON "shipper_orders" ("player_id") WHERE "status" = 'OFFERED';
CREATE UNIQUE INDEX "shipper_orders_one_running_per_player" ON "shipper_orders" ("player_id")
  WHERE "status" IN ('ACTIVE', 'AT_PICKUP', 'CARRYING', 'AT_DROPOFF', 'RETURNING');
CREATE INDEX "shipper_orders_dispatch_idx" ON "shipper_orders" ("status", "deadline_at")
  WHERE "status" IN ('OFFERED', 'ACTIVE', 'AT_PICKUP', 'CARRYING', 'AT_DROPOFF', 'RETURNING');
DROP INDEX "shipper_orders_one_active_per_player";
