-- Migration M17 & M22: Chat zone, báo cáo, kiểm duyệt & từ cấm (Task 54, ADR-042, PD-42)
--
-- Impact Analysis:
-- - Chỉ tạo mới 2 enum ("ReportState", "ModerationKind") và 4 bảng ("chat_logs", "chat_reports", "moderation_actions", "chat_banned_words").
-- - Không sửa/xóa cột hoặc bảng hiện hữu; không khóa ghi bảng "players" hay "admin_users" ngoài thao tác gắn FK thông thường.
-- - Foreign key retention policy (R5):
--   * "chat_reports"."chat_log_id" -> ON DELETE SET NULL (xóa chat_logs sau 30 ngày không bị chặn bởi báo cáo).
--   * "moderation_actions"."report_id" -> ON DELETE SET NULL (xóa chat_reports sau 180 ngày vẫn giữ lịch sử xử phạt).
-- - Seed mặc định "chat_banned_words" chạy một lần trong migration bằng ON CONFLICT DO NOTHING để Admin xóa hết cũng không bị seed lại hồi sinh.
--
-- Rollback / Forward-Recovery Note:
-- - Nếu cần rollback trước khi dùng dữ liệu: DROP TABLE IF EXISTS "moderation_actions", "chat_reports", "chat_logs", "chat_banned_words"; DROP TYPE IF EXISTS "ModerationKind", "ReportState";
-- - Nếu đã phát sinh dữ liệu thật, không chạy DROP phá hủy; dùng forward-fix migration để sửa/bổ sung cột/index.

CREATE TYPE "ReportState" AS ENUM ('PENDING', 'REVIEWING', 'RESOLVED', 'DISMISSED');

CREATE TYPE "ModerationKind" AS ENUM ('AUTO_MUTE', 'MUTE', 'UNMUTE', 'BAN', 'UNBAN', 'WARN', 'DISMISS');

CREATE TABLE "chat_logs" (
    "id" TEXT NOT NULL,
    "zone_code" VARCHAR(32) NOT NULL,
    "channel" VARCHAR(32) NOT NULL DEFAULT 'zone',
    "player_id" TEXT NOT NULL,
    "username" VARCHAR(32) NOT NULL,
    "message" VARCHAR(200) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_reports" (
    "id" TEXT NOT NULL,
    "reporter_id" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "chat_log_id" TEXT,
    "reason" VARCHAR(300) NOT NULL,
    "state" "ReportState" NOT NULL DEFAULT 'PENDING',
    "resolved_by" TEXT,
    "resolved_at" TIMESTAMP(3),
    "resolution_note" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "moderation_actions" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "kind" "ModerationKind" NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "until" TIMESTAMP(3),
    "admin_id" TEXT,
    "report_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_actions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chat_banned_words" (
    "word" VARCHAR(64) NOT NULL,
    "added_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_banned_words_pkey" PRIMARY KEY ("word")
);

CREATE INDEX "chat_logs_created_at_idx" ON "chat_logs"("created_at");
CREATE INDEX "chat_logs_zone_code_channel_created_at_idx" ON "chat_logs"("zone_code", "channel", "created_at");
CREATE INDEX "chat_logs_player_id_created_at_idx" ON "chat_logs"("player_id", "created_at");

CREATE UNIQUE INDEX "chat_reports_reporter_id_chat_log_id_key" ON "chat_reports"("reporter_id", "chat_log_id");
CREATE INDEX "chat_reports_state_created_at_idx" ON "chat_reports"("state", "created_at");
CREATE INDEX "chat_reports_target_id_created_at_idx" ON "chat_reports"("target_id", "created_at");
CREATE INDEX "chat_reports_created_at_idx" ON "chat_reports"("created_at");

CREATE INDEX "moderation_actions_player_id_created_at_idx" ON "moderation_actions"("player_id", "created_at");
CREATE INDEX "moderation_actions_player_id_kind_created_at_idx" ON "moderation_actions"("player_id", "kind", "created_at");

ALTER TABLE "chat_logs" ADD CONSTRAINT "chat_logs_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_reports" ADD CONSTRAINT "chat_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_reports" ADD CONSTRAINT "chat_reports_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_reports" ADD CONSTRAINT "chat_reports_chat_log_id_fkey" FOREIGN KEY ("chat_log_id") REFERENCES "chat_logs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "chat_reports" ADD CONSTRAINT "chat_reports_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "chat_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "chat_banned_words" ADD CONSTRAINT "chat_banned_words_added_by_fkey" FOREIGN KEY ("added_by") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "chat_banned_words" ("word") VALUES
  ('địt'),
  ('đụ'),
  ('lồn'),
  ('cặc'),
  ('buồi'),
  ('đĩ'),
  ('ngu lồn'),
  ('óc chó'),
  ('chó đẻ'),
  ('mẹ kiếp'),
  ('khốn nạn'),
  ('scam'),
  ('hack xu'),
  ('bán acc')
ON CONFLICT ("word") DO NOTHING;
