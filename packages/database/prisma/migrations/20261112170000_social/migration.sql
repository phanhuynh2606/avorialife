-- M12 + M13 Bạn bè, chặn, nhật ký vườn (task 56). Bảng mới, không cần backfill. Rollback: forward-fix bằng migration mới.

-- CreateEnum
CREATE TYPE "FriendshipState" AS ENUM ('PENDING', 'ACCEPTED');

-- CreateTable
CREATE TABLE "friendships" (
    "player_a" TEXT NOT NULL,
    "player_b" TEXT NOT NULL,
    "state" "FriendshipState" NOT NULL DEFAULT 'PENDING',
    "requested_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "friendships_pkey" PRIMARY KEY ("player_a","player_b")
);

-- CreateTable
CREATE TABLE "player_blocks" (
    "blocker_id" TEXT NOT NULL,
    "blocked_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_blocks_pkey" PRIMARY KEY ("blocker_id","blocked_id")
);

-- CreateTable
CREATE TABLE "farm_interactions" (
    "id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "detail" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "farm_interactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "friendships_player_b_idx" ON "friendships"("player_b");

-- CreateIndex
CREATE INDEX "farm_interactions_actor_id_kind_created_at_idx" ON "farm_interactions"("actor_id", "kind", "created_at");

-- CreateIndex
CREATE INDEX "farm_interactions_owner_id_created_at_idx" ON "farm_interactions"("owner_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_player_a_fkey" FOREIGN KEY ("player_a") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_player_b_fkey" FOREIGN KEY ("player_b") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_blocks" ADD CONSTRAINT "player_blocks_blocker_id_fkey" FOREIGN KEY ("blocker_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_blocks" ADD CONSTRAINT "player_blocks_blocked_id_fkey" FOREIGN KEY ("blocked_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_interactions" ADD CONSTRAINT "farm_interactions_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_interactions" ADD CONSTRAINT "farm_interactions_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

