BEGIN;

ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'PET_BUY';
ALTER TYPE "LedgerReason" ADD VALUE IF NOT EXISTS 'PET_FOOD';

-- Ngừng ghi từ API phiên bản cũ trước khi backfill rồi cập nhật API, realtime và worker cùng đợt.
-- Giữ guard_dogs để đối soát. Nếu đã phát sinh giao dịch pet, sửa tiến thay vì rollback về API cũ.
CREATE TABLE "pets" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "species" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tier" INTEGER NOT NULL DEFAULT 1,
    "fed_since" TIMESTAMP(3),
    "fed_until" TIMESTAMP(3),
    "affection" INTEGER NOT NULL DEFAULT 0,
    "last_petted_at" TIMESTAMP(3),
    "petted_today" INTEGER NOT NULL DEFAULT 0,
    "role" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "pets_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "pets_owner_id_idx" ON "pets"("owner_id");
CREATE UNIQUE INDEX "pets_one_guard_per_owner" ON "pets"("owner_id") WHERE "role" = 'guard';

ALTER TABLE "players" ADD COLUMN "walking_pet_id" TEXT;
CREATE INDEX "players_walking_pet_id_idx" ON "players"("walking_pet_id");
ALTER TABLE "players" ADD CONSTRAINT "players_walking_pet_id_fkey"
    FOREIGN KEY ("walking_pet_id") REFERENCES "pets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Dùng ID cũ để copy lại không sinh thêm pet, giữ cả bậc, hạn ăn và ngày nhận nuôi.
INSERT INTO "pets" ("id", "owner_id", "species", "name", "tier", "fed_until", "role", "created_at", "updated_at")
SELECT "player_id", "player_id", 'shiba', 'Cậu Vàng', "tier", "fed_until", 'guard', "created_at", "created_at"
FROM "guard_dogs"
ON CONFLICT DO NOTHING;

COMMIT;
