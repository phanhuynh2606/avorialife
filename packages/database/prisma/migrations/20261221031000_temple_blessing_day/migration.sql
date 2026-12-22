-- Lời chúc Đền Ngọc Sơn 1 lần/ngày theo ngày game giờ VN (UPG-09): cột nullable, không cần backfill.
-- Rollback: ALTER TABLE "players" DROP COLUMN "last_temple_blessing_day";
ALTER TABLE "players" ADD COLUMN "last_temple_blessing_day" DATE;
