CREATE TABLE "shipper_parcels" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sender_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "recipient_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "request_key" TEXT NOT NULL,
    "offer" JSONB NOT NULL,
    "item" JSONB NOT NULL,
    "fee_xu" INTEGER NOT NULL,
    "offer_until" TIMESTAMP(3) NOT NULL,
    "bot_travel_ms" INTEGER NOT NULL,
    "bot_due_at" TIMESTAMP(3) NOT NULL,
    "bot_started_at" TIMESTAMP(3),
    "order_id" TEXT REFERENCES "shipper_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "cancelled_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    CONSTRAINT "shipper_parcels_distinct_players" CHECK ("sender_id" <> "recipient_id")
);
CREATE UNIQUE INDEX "shipper_parcels_sender_id_request_key_key" ON "shipper_parcels"("sender_id", "request_key");
CREATE UNIQUE INDEX "shipper_parcels_order_id_key" ON "shipper_parcels"("order_id");
CREATE INDEX "shipper_parcels_bot_due_at_idx" ON "shipper_parcels"("bot_due_at");
CREATE INDEX "shipper_parcels_offer_until_idx" ON "shipper_parcels"("offer_until");

ALTER TYPE "LedgerReason" ADD VALUE 'SHIPPER_PARCEL_CHARGE';
ALTER TYPE "LedgerReason" ADD VALUE 'SHIPPER_PARCEL_REFUND';
