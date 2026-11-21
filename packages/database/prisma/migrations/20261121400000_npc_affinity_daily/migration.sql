-- Độ thân NPC: đếm thân từ dịch vụ theo ngày để giới hạn mỗi ngày (28.6 mục 9b-c)
ALTER TABLE "npc_affinity" ADD COLUMN "day" DATE, ADD COLUMN "today_gain" INTEGER NOT NULL DEFAULT 0;
