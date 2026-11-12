-- M10 Hộp thư (MAIL-001, PD-15). Bảng mới, không cần backfill. Rollback: forward-fix bằng migration mới.

-- AlterEnum
ALTER TYPE "LedgerReason" ADD VALUE 'MAIL_CLAIM';

-- CreateTable
CREATE TABLE "mails" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "attachments" JSONB NOT NULL DEFAULT '{}',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "claimed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mails_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mails_player_id_created_at_idx" ON "mails"("player_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "mails" ADD CONSTRAINT "mails_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

