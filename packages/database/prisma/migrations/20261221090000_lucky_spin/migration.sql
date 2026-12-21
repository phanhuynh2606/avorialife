-- Additive only. On rollback leave the enum value for historical transactions.
ALTER TYPE "LedgerReason" ADD VALUE 'LUCKY_SPIN';
