-- Các stack đã tồn tại giữ NULL. Khi quay lại bản cũ, cần dừng luồng cấp hàng và thu hồi hết stack đã khóa trước.
ALTER TABLE "inventory_items"
  ADD COLUMN "shipper_order_id" TEXT,
  ADD CONSTRAINT "inventory_items_shipper_order_id_fkey"
    FOREIGN KEY ("shipper_order_id") REFERENCES "shipper_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "inventory_items_shipper_cargo_in_bag_check"
    CHECK ("shipper_order_id" IS NULL OR "storage_type" = 'INVENTORY');

CREATE INDEX "inventory_items_shipper_order_id_idx" ON "inventory_items"("shipper_order_id");
