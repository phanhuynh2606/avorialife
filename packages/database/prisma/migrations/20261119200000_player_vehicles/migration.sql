-- AlterTable
ALTER TABLE "players" ADD COLUMN "active_vehicle" TEXT;

-- CreateTable
CREATE TABLE "player_vehicles" (
    "player_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fuel_m" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "charge_until" TIMESTAMP(3),
    "customization" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_vehicles_pkey" PRIMARY KEY ("player_id","kind"),
    CONSTRAINT "player_vehicles_fuel_m_check" CHECK ("fuel_m" >= 0)
);

-- AddForeignKey
ALTER TABLE "player_vehicles" ADD CONSTRAINT "player_vehicles_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: ai đã mua xe đạp (bicycle_at) thì có xe đạp và đang chọn nó; chạy lại không nhân đôi
INSERT INTO "player_vehicles" ("player_id", "kind", "created_at")
SELECT "id", 'bicycle', "bicycle_at" FROM "players" WHERE "bicycle_at" IS NOT NULL
ON CONFLICT DO NOTHING;
UPDATE "players" SET "active_vehicle" = 'bicycle' WHERE "bicycle_at" IS NOT NULL AND "active_vehicle" IS NULL;
