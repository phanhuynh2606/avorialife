-- Mở rộng schema tại chỗ. Đơn cũ giữ NULL, không chạy backfill.
-- Khi sửa tiến, giữ cột và enum để bảo toàn lịch sử.
ALTER TYPE "LedgerReason" ADD VALUE 'SHIPPER_TIP';

ALTER TABLE "shipper_orders"
  ADD COLUMN "stars" INTEGER,
  ADD COLUMN "review" TEXT,
  ADD CONSTRAINT "shipper_orders_rating_check" CHECK (
    ("stars" IS NULL AND "review" IS NULL) OR
    ("status" = 'COMPLETED' AND "stars" IS NOT NULL AND "stars" BETWEEN 1 AND 5
      AND "review" IS NOT NULL AND length("review") > 0)
  ) NOT VALID;

ALTER TABLE "shipper_orders" VALIDATE CONSTRAINT "shipper_orders_rating_check";
