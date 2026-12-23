ALTER TABLE "accounts" ADD COLUMN "reset_hash" TEXT, ADD COLUMN "reset_expires_at" TIMESTAMP(3);
CREATE UNIQUE INDEX "accounts_reset_hash_key" ON "accounts" ("reset_hash");
