ALTER TYPE "LedgerReason" ADD VALUE 'DRIVING_EXAM_FEE';
CREATE TYPE "DrivingExamPhase" AS ENUM ('THEORY', 'SAFETY', 'PRACTICE', 'FAILED', 'PASSED');

CREATE TABLE "driving_exam_attempts" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "license" TEXT NOT NULL CHECK ("license" IN ('A1', 'B')),
    "request_key" TEXT NOT NULL,
    "phase" "DrivingExamPhase" NOT NULL DEFAULT 'THEORY',
    "snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_at" TIMESTAMP(3),
    "deadline_at" TIMESTAMP(3),
    "city_visit" TEXT,
    "retry_at" TIMESTAMP(3),
    "result" TEXT,
    CONSTRAINT "driving_exam_attempts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "driving_exam_attempts_player_id_fkey"
      FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "driving_exam_attempts_player_id_request_key_key" ON "driving_exam_attempts"("player_id", "request_key");
CREATE INDEX "driving_exam_attempts_player_id_license_created_at_idx" ON "driving_exam_attempts"("player_id", "license", "created_at" DESC);
CREATE INDEX "driving_exam_attempts_phase_deadline_at_idx" ON "driving_exam_attempts"("phase", "deadline_at");
CREATE UNIQUE INDEX "driving_exam_attempts_one_active_per_player"
  ON "driving_exam_attempts"("player_id") WHERE "phase" IN ('THEORY', 'SAFETY', 'PRACTICE');
