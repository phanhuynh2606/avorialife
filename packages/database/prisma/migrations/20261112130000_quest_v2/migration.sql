-- M8 nhiệm vụ v2 (QUEST-002, ADR-045): trạng thái nhiệm vụ, tiến độ nhiều mục tiêu, độ thân NPC.
-- Rollback: forward-fix (bỏ cột state/steps, bảng npc_affinity không ảnh hưởng ledger).

-- CreateEnum
CREATE TYPE "QuestState" AS ENUM ('ACTIVE', 'DONE', 'CLAIMED');

-- AlterTable
ALTER TABLE "quest_progress" ADD COLUMN     "state" "QuestState" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "steps" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- Backfill: dòng đã nhận thưởng thành CLAIMED
UPDATE "quest_progress" SET "state" = 'CLAIMED' WHERE "claimed_at" IS NOT NULL;

-- CreateTable
CREATE TABLE "npc_affinity" (
    "player_id" TEXT NOT NULL,
    "npc_code" TEXT NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "npc_affinity_pkey" PRIMARY KEY ("player_id","npc_code")
);

-- AddForeignKey
ALTER TABLE "npc_affinity" ADD CONSTRAINT "npc_affinity_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
