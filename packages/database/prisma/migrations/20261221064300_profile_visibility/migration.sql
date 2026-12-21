-- Quyền riêng tư hồ sơ/vườn (UPG-13b): ai được xem hồ sơ và vườn của người chơi, mặc định PUBLIC nên không đổi hành vi cũ, không cần backfill.
-- PUBLIC: ai cũng xem; FRIENDS: bạn ACCEPTED hoặc đang kết hôn; PRIVATE: chỉ chính mình. Không chặn vặt trộm và giúp đỡ.
-- Rollback: ALTER TABLE "players" DROP COLUMN "profile_visibility"; DROP TYPE "ProfileVisibility";
-- CreateEnum
CREATE TYPE "ProfileVisibility" AS ENUM ('PUBLIC', 'FRIENDS', 'PRIVATE');

-- AlterTable
ALTER TABLE "players" ADD COLUMN     "profile_visibility" "ProfileVisibility" NOT NULL DEFAULT 'PUBLIC';
