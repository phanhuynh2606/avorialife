ALTER TYPE "LedgerReason" ADD VALUE 'REFERRAL_REWARD';

CREATE TABLE "player_referrals" (
  "invitee_id" TEXT PRIMARY KEY REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "inviter_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "rewarded_at" TIMESTAMP(3),
  CONSTRAINT "player_referrals_no_self_invite" CHECK ("inviter_id" <> "invitee_id")
);

CREATE INDEX "player_referrals_inviter_id_rewarded_at_idx"
  ON "player_referrals" ("inviter_id", "rewarded_at");
