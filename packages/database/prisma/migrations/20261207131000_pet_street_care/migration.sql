CREATE TABLE "pet_street_care" (
  "actor_id" TEXT NOT NULL,
  "command_key" TEXT NOT NULL,
  "player_a_id" TEXT NOT NULL,
  "player_b_id" TEXT NOT NULL,
  "day" TEXT NOT NULL,
  CONSTRAINT "pet_street_care_pkey" PRIMARY KEY ("actor_id", "command_key")
);

CREATE INDEX "pet_street_care_player_a_id_day_idx" ON "pet_street_care" ("player_a_id", "day");
CREATE INDEX "pet_street_care_player_b_id_day_idx" ON "pet_street_care" ("player_b_id", "day");
