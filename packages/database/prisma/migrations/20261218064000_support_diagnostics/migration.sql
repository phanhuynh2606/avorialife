-- Nullable, no backfill. Older API versions ignore the column on rollback.
ALTER TABLE "support_tickets" ADD COLUMN "diagnostics" JSONB;
