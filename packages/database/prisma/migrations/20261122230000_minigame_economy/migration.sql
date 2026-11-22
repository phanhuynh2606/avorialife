-- Khu Trò Chơi Wave 1: ván chơi bằng Xu. Chỉ thêm bảng/enum mới, không đụng dữ liệu cũ.
-- Hoàn tác (thủ công, cần duyệt): gỡ 2 bảng minigame_* và type MinigameMatchStatus; giá trị LedgerReason mới để lại vô hại.
ALTER TYPE "LedgerReason" ADD VALUE 'MINIGAME_STAKE';
ALTER TYPE "LedgerReason" ADD VALUE 'MINIGAME_WIN';
ALTER TYPE "LedgerReason" ADD VALUE 'MINIGAME_REFUND';
ALTER TYPE "LedgerReason" ADD VALUE 'MINIGAME_REWARD';

CREATE TYPE "MinigameMatchStatus" AS ENUM ('PLAYING', 'SETTLED', 'REFUNDED', 'FLAGGED');

CREATE TABLE "minigame_matches" (
    "id" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "game" VARCHAR(32) NOT NULL,
    "venue" VARCHAR(32) NOT NULL,
    "economy" VARCHAR(16) NOT NULL,
    "stake" INTEGER NOT NULL,
    "status" "MinigameMatchStatus" NOT NULL DEFAULT 'PLAYING',
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    CONSTRAINT "minigame_matches_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "minigame_matches_status_idx" ON "minigame_matches"("status");

CREATE TABLE "minigame_match_players" (
    "match_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "ip_hash" VARCHAR(64) NOT NULL,
    "net_xu" INTEGER NOT NULL DEFAULT 0,
    "reward_xu" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "minigame_match_players_pkey" PRIMARY KEY ("match_id","player_id")
);
CREATE INDEX "minigame_match_players_player_id_started_at_idx" ON "minigame_match_players"("player_id", "started_at");
ALTER TABLE "minigame_match_players" ADD CONSTRAINT "minigame_match_players_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "minigame_matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "minigame_match_players" ADD CONSTRAINT "minigame_match_players_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
