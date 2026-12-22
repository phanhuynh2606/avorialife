-- Có thể quay lại bản ứng dụng cũ và giữ nguyên dữ liệu đã mua.
ALTER TABLE "characters" ADD COLUMN "outfit" JSONB;
CREATE TABLE "player_wardrobe" (
  "player_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('item','palette','preset')),
  "code" TEXT NOT NULL,
  PRIMARY KEY ("player_id","kind","code")
);
