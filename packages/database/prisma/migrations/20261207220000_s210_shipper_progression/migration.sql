CREATE TABLE "shipper_regulars" (
  "player_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "npc_code" TEXT NOT NULL,
  "deliveries" INTEGER NOT NULL DEFAULT 0 CHECK ("deliveries" >= 0),
  PRIMARY KEY ("player_id", "npc_code")
);

CREATE TABLE "shipper_weekly_rankings" (
  "week_start" TIMESTAMP(3) PRIMARY KEY,
  "winners" JSONB NOT NULL
);

CREATE INDEX "shipper_orders_weekly_qualifying_idx"
  ON "shipper_orders" ("completed_at", "player_id")
  WHERE "status" = 'COMPLETED' AND "stars" >= 4;

-- completed_total was added after deliveries already existed.
UPDATE "shipper_profiles" AS profile
SET "completed_total" = history.total
FROM (
  SELECT "player_id", COUNT(*)::integer AS total
  FROM "shipper_orders" WHERE "status" = 'COMPLETED' GROUP BY "player_id"
) AS history
WHERE profile."player_id" = history."player_id" AND profile."completed_total" < history.total;
