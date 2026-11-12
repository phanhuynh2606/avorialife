-- Nâng túi (task 36). Chỉ thêm: người chơi cũ nhận 30 ô như hiện tại
ALTER TYPE "LedgerReason" ADD VALUE 'BAG_UPGRADE';
ALTER TABLE "players" ADD COLUMN "inventory_capacity" INTEGER NOT NULL DEFAULT 30;
