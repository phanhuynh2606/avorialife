-- CreateTable
CREATE TABLE "daily_orders" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "slot" INTEGER NOT NULL,
    "vip" BOOLEAN NOT NULL DEFAULT false,
    "items" JSONB NOT NULL,
    "reward_xu" INTEGER NOT NULL,
    "xp" INTEGER NOT NULL,
    "rerolls" INTEGER NOT NULL DEFAULT 0,
    "delivered_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "daily_orders_player_id_day_slot_key" ON "daily_orders"("player_id", "day", "slot");

-- AddForeignKey
ALTER TABLE "daily_orders" ADD CONSTRAINT "daily_orders_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

