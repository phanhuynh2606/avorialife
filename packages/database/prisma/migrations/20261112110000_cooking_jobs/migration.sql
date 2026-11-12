-- Bếp (task 24). Chỉ thêm bảng mới
CREATE TABLE "cooking_jobs" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "stove" INTEGER NOT NULL,
    "recipe_code" TEXT NOT NULL,
    "consumed" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finish_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "cooking_jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cooking_jobs_player_id_stove_key" ON "cooking_jobs"("player_id", "stove");

ALTER TABLE "cooking_jobs" ADD CONSTRAINT "cooking_jobs_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
