-- Góp ý người chơi + upvote; chỉ thêm bảng mới nên rollback = DROP 2 bảng
CREATE TABLE "feedbacks" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "images" BYTEA[],
    "image_types" TEXT[],
    "votes" INTEGER NOT NULL DEFAULT 0,
    "admin_reply" TEXT,
    "reward_xu" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "feedbacks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "feedbacks_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "feedbacks_votes_nonneg" CHECK ("votes" >= 0)
);
CREATE INDEX "feedbacks_status_votes_idx" ON "feedbacks"("status", "votes" DESC);
CREATE INDEX "feedbacks_created_at_idx" ON "feedbacks"("created_at" DESC);
CREATE INDEX "feedbacks_player_id_created_at_idx" ON "feedbacks"("player_id", "created_at");

CREATE TABLE "feedback_votes" (
    "feedback_id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "feedback_votes_pkey" PRIMARY KEY ("feedback_id", "player_id"),
    CONSTRAINT "feedback_votes_feedback_id_fkey" FOREIGN KEY ("feedback_id") REFERENCES "feedbacks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "feedback_votes_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "feedback_votes_player_id_idx" ON "feedback_votes"("player_id");
