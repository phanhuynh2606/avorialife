BEGIN;

CREATE UNIQUE INDEX "player_referrals_invitee_id_inviter_id_key"
  ON "player_referrals" ("invitee_id", "inviter_id");

CREATE TABLE "player_referral_claims" (
  "invitee_id" TEXT NOT NULL,
  "milestone_level" INTEGER NOT NULL,
  "inviter_id" TEXT NOT NULL,
  "claimed_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "player_referral_claims_pkey" PRIMARY KEY ("invitee_id", "milestone_level"),
  CONSTRAINT "player_referral_claims_invitee_id_inviter_id_fkey"
    FOREIGN KEY ("invitee_id", "inviter_id") REFERENCES "player_referrals" ("invitee_id", "inviter_id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

-- Giữ ngày nhận mốc Cấp 10 cũ, không ghi thêm Xu vào sổ cái.
INSERT INTO "player_referral_claims" ("invitee_id", "milestone_level", "inviter_id", "claimed_at")
SELECT "invitee_id", 10, "inviter_id", "rewarded_at"
FROM "player_referrals"
WHERE "rewarded_at" IS NOT NULL
ON CONFLICT ("invitee_id", "milestone_level") DO NOTHING;

COMMIT;
