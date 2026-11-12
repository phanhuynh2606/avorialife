-- Giá tiệm chuyển sang config shop (ADR-030); 2 cột cũ không còn code dùng và toàn 0 trên dev
ALTER TABLE "item_definitions" DROP COLUMN "buy_price_gold", DROP COLUMN "buy_price_gems";

CREATE TABLE "shop_offer_purchases" (
    "player_id" TEXT NOT NULL,
    "offer_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "shop_offer_purchases_pkey" PRIMARY KEY ("player_id","offer_id")
);

ALTER TABLE "shop_offer_purchases" ADD CONSTRAINT "shop_offer_purchases_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
