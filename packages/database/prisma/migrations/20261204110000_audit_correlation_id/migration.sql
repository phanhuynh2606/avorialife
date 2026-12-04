-- Mã request cho audit (AGENTS.md: audit phải có correlation ID); cột cho phép null nên bản cũ vẫn ghi được
ALTER TABLE "audit_logs" ADD COLUMN "correlation_id" TEXT;
CREATE INDEX "audit_logs_correlation_id_idx" ON "audit_logs"("correlation_id");
