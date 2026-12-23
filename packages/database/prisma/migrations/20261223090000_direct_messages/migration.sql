-- Tin nhắn riêng dùng chung chat_logs để báo cáo, khóa chat và tự xóa áp dụng như chat khu vực.
ALTER TABLE "chat_logs" ADD COLUMN "recipient_id" TEXT, ADD COLUMN "read_at" TIMESTAMP(3);
ALTER TABLE "chat_logs" ADD CONSTRAINT "chat_logs_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "chat_logs_recipient_id_read_at_idx" ON "chat_logs"("recipient_id", "read_at");
