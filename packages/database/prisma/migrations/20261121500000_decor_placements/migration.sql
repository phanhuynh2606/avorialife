CREATE TABLE "decor_placements" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "item_code" TEXT NOT NULL,
    "x" INTEGER NOT NULL,
    "z" INTEGER NOT NULL,
    "rot" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "decor_placements_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "decor_placements_player_id_idx" ON "decor_placements"("player_id");
ALTER TABLE "decor_placements" ADD CONSTRAINT "decor_placements_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
