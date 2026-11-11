-- CreateTable
CREATE TABLE "quest_progress" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "quest_code" TEXT NOT NULL,
    "period_key" TEXT NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "claimed_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quest_progress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quest_progress_player_id_quest_code_period_key_key" ON "quest_progress"("player_id", "quest_code", "period_key");

-- AddForeignKey
ALTER TABLE "quest_progress" ADD CONSTRAINT "quest_progress_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

