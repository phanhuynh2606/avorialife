ALTER TABLE "farm_plots" ADD COLUMN "last_family" TEXT;
CREATE TABLE "crop_mastery" (
  "player_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "crop_key" TEXT NOT NULL,
  "harvests" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("player_id", "crop_key")
);
