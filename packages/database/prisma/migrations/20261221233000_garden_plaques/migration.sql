CREATE TABLE "garden_plaques" (
  "player_id" TEXT PRIMARY KEY REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "inscription" TEXT NOT NULL CHECK (char_length("inscription") BETWEEN 3 AND 16)
);
