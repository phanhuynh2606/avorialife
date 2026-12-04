-- Phiếu hỗ trợ riêng tư; chỉ thêm 1 bảng mới, bản cũ vẫn chạy được
CREATE TABLE "support_tickets" (
    "id" TEXT NOT NULL,
    "player_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "images" BYTEA[],
    "image_types" TEXT[],
    "admin_reply" TEXT,
    "compensation" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "support_tickets_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "support_tickets_player_id_created_at_idx" ON "support_tickets"("player_id", "created_at");
CREATE INDEX "support_tickets_status_created_at_idx" ON "support_tickets"("status", "created_at" DESC);
