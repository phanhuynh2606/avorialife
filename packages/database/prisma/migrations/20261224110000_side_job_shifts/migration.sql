-- Chỉ thêm bảng thống kê; bản ứng dụng cũ không đọc nên quay lại được.
CREATE TABLE "side_job_shifts" (
  "id" TEXT NOT NULL,
  "player_id" TEXT NOT NULL,
  "job" VARCHAR(16) NOT NULL,
  "started_at" TIMESTAMP(3) NOT NULL,
  "ended_at" TIMESTAMP(3) NOT NULL,
  "paid" INTEGER NOT NULL,
  CONSTRAINT "side_job_shifts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "side_job_shifts_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "side_job_shifts_ended_at_idx" ON "side_job_shifts"("ended_at");
