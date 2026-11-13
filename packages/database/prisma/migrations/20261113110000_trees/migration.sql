-- M22 Vườn cây ăn quả (task 49, PD-10): bảng tree_slots + enum ledger TREE_BUY. Chỉ thêm. Rollback: forward-fix bằng migration mới.
-- AlterEnum
ALTER TYPE "LedgerReason" ADD VALUE 'TREE_BUY';

-- CreateTable
CREATE TABLE "tree_slots" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "tree_code" TEXT NOT NULL,
    "planted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ready_at" TIMESTAMP(3) NOT NULL,
    "stolen_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "tree_slots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tree_slots_player_id_tree_code_key" ON "tree_slots"("player_id", "tree_code");

-- AddForeignKey
ALTER TABLE "tree_slots" ADD CONSTRAINT "tree_slots_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

