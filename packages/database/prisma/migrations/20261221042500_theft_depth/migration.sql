-- Trộm có chiều sâu (UPG-06): chỉ thêm cột, không cần backfill.
-- players.notoriety: Tai tiếng, mặc định 0; farm_interactions.response/responded_at: chủ vườn chọn Tha thứ/Trả đũa 1 lần.
-- Rollback: ALTER TABLE "farm_interactions" DROP COLUMN "response", DROP COLUMN "responded_at";
--           ALTER TABLE "players" DROP COLUMN "notoriety";
ALTER TABLE "farm_interactions" ADD COLUMN     "response" VARCHAR(16),
ADD COLUMN     "responded_at" TIMESTAMP(3);

ALTER TABLE "players" ADD COLUMN     "notoriety" INTEGER NOT NULL DEFAULT 0;
