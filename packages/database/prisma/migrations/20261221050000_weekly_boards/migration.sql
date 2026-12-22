-- BXH tuần cá nhân (UPG-04): chỉ thêm hai bảng, không cần backfill (điểm bắt đầu đếm từ khi bật).
-- weekly_scores: điểm tuần của từng người cho mỗi bảng (farmer, arcade); weekly_rankings: Top 10 đã chốt của tuần trước.
-- Rollback (chỉ khi chưa có dữ liệu cần giữ):
--   DROP TABLE "weekly_scores"; DROP TABLE "weekly_rankings";

-- CreateTable
CREATE TABLE "weekly_scores" (
    "player_id" TEXT NOT NULL,
    "board" VARCHAR(16) NOT NULL,
    "week_start" TIMESTAMP(3) NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "reached_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "weekly_scores_pkey" PRIMARY KEY ("player_id","board","week_start")
);

-- CreateTable
CREATE TABLE "weekly_rankings" (
    "board" VARCHAR(16) NOT NULL,
    "week_start" TIMESTAMP(3) NOT NULL,
    "winners" JSONB NOT NULL,

    CONSTRAINT "weekly_rankings_pkey" PRIMARY KEY ("board","week_start")
);

-- CreateIndex
CREATE INDEX "weekly_scores_board_week_start_score_idx" ON "weekly_scores"("board", "week_start", "score" DESC);

-- AddForeignKey
ALTER TABLE "weekly_scores" ADD CONSTRAINT "weekly_scores_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
