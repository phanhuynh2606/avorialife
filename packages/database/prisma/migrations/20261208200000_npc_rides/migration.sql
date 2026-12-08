ALTER TYPE "LedgerReason" ADD VALUE 'NPC_RIDE_FARE';
ALTER TYPE "LedgerReason" ADD VALUE 'NPC_RIDE_REFUND';

CREATE TABLE "npc_rides" (
  "id" TEXT PRIMARY KEY,
  "player_id" TEXT NOT NULL REFERENCES "players" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "free" BOOLEAN NOT NULL,
  "charged_xu" INTEGER NOT NULL CHECK ("charged_xu" >= 0),
  "refunded_xu" INTEGER NOT NULL DEFAULT 0 CHECK ("refunded_xu" >= 0 AND "refunded_xu" <= "charged_xu"),
  "started_at" TIMESTAMP(3) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "ended_at" TIMESTAMP(3),
  "cooldown_at" TIMESTAMP(3)
);

CREATE INDEX "npc_rides_player_id_started_at_idx" ON "npc_rides" ("player_id", "started_at");
CREATE INDEX "npc_rides_player_id_cooldown_at_idx" ON "npc_rides" ("player_id", "cooldown_at");
CREATE UNIQUE INDEX "npc_rides_one_open_idx" ON "npc_rides" ("player_id") WHERE "ended_at" IS NULL;
