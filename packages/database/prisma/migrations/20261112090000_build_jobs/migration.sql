-- Xây nhà theo thời gian thực (task 35). Chỉ thêm bảng mới
CREATE TABLE "build_jobs" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "to_level" INTEGER NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finish_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),
    CONSTRAINT "build_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "build_jobs_player_id_idx" ON "build_jobs"("player_id");

-- Mỗi công trình tối đa 1 job đang xây: 2 request song song thì request sau vấp UNIQUE
CREATE UNIQUE INDEX "build_jobs_one_active" ON "build_jobs"("player_id", "target") WHERE "completed_at" IS NULL;

ALTER TABLE "build_jobs" ADD CONSTRAINT "build_jobs_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
