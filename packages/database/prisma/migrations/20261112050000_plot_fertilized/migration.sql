-- Phân bón 1 lần/vụ (PD-09). Chỉ thêm cột, mặc định false cho ô hiện có.
ALTER TABLE "farm_plots" ADD COLUMN "fertilized" BOOLEAN NOT NULL DEFAULT false;
