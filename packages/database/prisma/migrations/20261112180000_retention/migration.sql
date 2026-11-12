-- M19 Giữ chân: quà đăng nhập, hồi hương, sổ sưu tập, danh hiệu (task 59). Thêm cột có thể null + bảng mới, không cần backfill. Rollback: forward-fix bằng migration mới.

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LedgerReason" ADD VALUE 'LOGIN_REWARD';
ALTER TYPE "LedgerReason" ADD VALUE 'COMEBACK';

-- AlterTable
ALTER TABLE "players" ADD COLUMN     "active_title" TEXT,
ADD COLUMN     "last_comeback_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "login_rewards" (
    "player_id" TEXT NOT NULL,
    "day_index" INTEGER NOT NULL DEFAULT 0,
    "last_claim_day" TEXT,

    CONSTRAINT "login_rewards_pkey" PRIMARY KEY ("player_id")
);

-- CreateTable
CREATE TABLE "collection_entries" (
    "player_id" TEXT NOT NULL,
    "item_code" TEXT NOT NULL,
    "first_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "collection_entries_pkey" PRIMARY KEY ("player_id","item_code")
);

-- CreateTable
CREATE TABLE "player_titles" (
    "player_id" TEXT NOT NULL,
    "title_code" TEXT NOT NULL,
    "earned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_titles_pkey" PRIMARY KEY ("player_id","title_code")
);

-- AddForeignKey
ALTER TABLE "login_rewards" ADD CONSTRAINT "login_rewards_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_entries" ADD CONSTRAINT "collection_entries_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_titles" ADD CONSTRAINT "player_titles_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

