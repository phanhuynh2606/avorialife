BEGIN;

ALTER TABLE "KioskLease" RENAME TO kiosk_leases;
ALTER TABLE "KioskLot" RENAME TO kiosk_lots;
ALTER TABLE "KioskEntry" RENAME TO kiosk_entries;

ALTER TABLE kiosk_leases RENAME COLUMN "guildId" TO guild_id;
ALTER TABLE kiosk_lots RENAME COLUMN "leaseId" TO lease_id;
ALTER TABLE kiosk_lots RENAME COLUMN "playerId" TO player_id;
ALTER TABLE kiosk_entries RENAME COLUMN "leaseId" TO lease_id;
ALTER TABLE kiosk_entries RENAME COLUMN "createdAt" TO created_at;

ALTER TABLE kiosk_leases RENAME CONSTRAINT "KioskLease_pkey" TO kiosk_leases_pkey;
ALTER TABLE kiosk_leases RENAME CONSTRAINT "KioskLease_guildId_fkey" TO kiosk_leases_guild_id_fkey;
ALTER TABLE kiosk_leases RENAME CONSTRAINT "KioskLease_check" TO kiosk_leases_check;
ALTER TABLE kiosk_lots RENAME CONSTRAINT "KioskLot_pkey" TO kiosk_lots_pkey;
ALTER TABLE kiosk_lots RENAME CONSTRAINT "KioskLot_leaseId_fkey" TO kiosk_lots_lease_id_fkey;
ALTER TABLE kiosk_lots RENAME CONSTRAINT "KioskLot_playerId_fkey" TO kiosk_lots_player_id_fkey;
ALTER TABLE kiosk_lots RENAME CONSTRAINT "KioskLot_check" TO kiosk_lots_check;
ALTER TABLE kiosk_entries RENAME CONSTRAINT "KioskEntry_pkey" TO kiosk_entries_pkey;
ALTER TABLE kiosk_entries RENAME CONSTRAINT "KioskEntry_leaseId_fkey" TO kiosk_entries_lease_id_fkey;

ALTER INDEX "KioskLease_closed_week_idx" RENAME TO kiosk_leases_closed_week_idx;
ALTER INDEX "KioskLease_week_slot_key" RENAME TO kiosk_leases_week_slot_key;
ALTER INDEX "KioskLease_week_guildId_key" RENAME TO kiosk_leases_week_guild_id_key;
ALTER INDEX "KioskLot_leaseId_id_idx" RENAME TO kiosk_lots_lease_id_id_idx;
ALTER INDEX "KioskEntry_leaseId_idx" RENAME TO kiosk_entries_lease_id_idx;
ALTER SEQUENCE "KioskLot_id_seq" RENAME TO kiosk_lots_id_seq;

-- PostgreSQL 18+ also names NOT NULL constraints.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conrelid::regclass AS tbl, conname, attname
    FROM pg_constraint JOIN pg_attribute ON attrelid = conrelid AND attnum = conkey[1]
    WHERE contype = 'n' AND conname LIKE 'Kiosk%'
      AND conrelid IN ('kiosk_leases'::regclass, 'kiosk_lots'::regclass, 'kiosk_entries'::regclass)
  LOOP
    EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT %I TO %I',
      c.tbl, c.conname, c.tbl::text || '_' || c.attname || '_not_null');
  END LOOP;
END $$;

COMMIT;
