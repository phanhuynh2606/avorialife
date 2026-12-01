ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'SHIPPER_REWARD';

CREATE TYPE "ShipperOrderStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CANCELLED', 'EXPIRED');

CREATE TABLE "shipper_profiles" (
    "player_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "reputation" INTEGER NOT NULL DEFAULT 0,
    "first_trip_completed" BOOLEAN NOT NULL DEFAULT false,
    "cooldown_until" TIMESTAMP(3),
    "board" JSONB NOT NULL DEFAULT '[]',
    "board_expires_at" TIMESTAMP(3),
    CONSTRAINT "shipper_profiles_pkey" PRIMARY KEY ("player_id"),
    CONSTRAINT "shipper_profiles_reputation_check" CHECK ("reputation" >= 0)
);

CREATE TABLE "shipper_orders" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "status" "ShipperOrderStatus" NOT NULL DEFAULT 'ACTIVE',
    "offer" JSONB NOT NULL,
    "first_trip_reward" JSONB NOT NULL,
    "accepted_at" TIMESTAMP(3) NOT NULL,
    "deadline_at" TIMESTAMP(3) NOT NULL,
    "picked_up_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "delivery_key" TEXT,
    "delivery_receipt" JSONB,
    CONSTRAINT "shipper_orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shipper_orders_deadline_check" CHECK ("deadline_at" > "accepted_at")
);

CREATE INDEX "shipper_orders_player_id_status_completed_at_idx"
    ON "shipper_orders"("player_id", "status", "completed_at");

CREATE UNIQUE INDEX "shipper_orders_one_active_per_player"
    ON "shipper_orders"("player_id") WHERE "status" = 'ACTIVE';
