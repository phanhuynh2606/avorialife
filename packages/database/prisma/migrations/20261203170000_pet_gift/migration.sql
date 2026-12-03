-- Thú cưng 2.0: quà ngày, giới hạn cộng thân khi cho ăn món nhà làm, vé đổi tên
ALTER TYPE "LedgerReason" ADD VALUE 'PET_TICKET';

ALTER TABLE "pets"
  ADD COLUMN "last_gift_day" TEXT,
  ADD COLUMN "feed_bond_day" TEXT,
  ADD COLUMN "feed_bond_count" INTEGER NOT NULL DEFAULT 0;
