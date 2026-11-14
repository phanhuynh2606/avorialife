-- M16: vị trí cuối ngoài phố (task 53, ADR-033). Bảng mới, không đụng dữ liệu cũ.
CREATE TABLE "character_location_checkpoints" (
    "player_id" TEXT NOT NULL,
    "zone_id" VARCHAR(32) NOT NULL,
    "x" REAL NOT NULL,
    "y" REAL NOT NULL,
    "saved_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "character_location_checkpoints_pkey" PRIMARY KEY ("player_id")
);

ALTER TABLE "character_location_checkpoints" ADD CONSTRAINT "character_location_checkpoints_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
