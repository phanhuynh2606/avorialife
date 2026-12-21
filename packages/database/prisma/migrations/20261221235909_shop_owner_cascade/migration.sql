ALTER TABLE "shop_leases"
  DROP CONSTRAINT "shop_leases_owner_id_fkey",
  ADD CONSTRAINT "shop_leases_owner_id_fkey"
    FOREIGN KEY ("owner_id") REFERENCES "players"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
