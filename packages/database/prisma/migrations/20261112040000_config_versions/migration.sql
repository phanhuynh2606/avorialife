-- Config gameplay có version (ADR-026). Chỉ thêm bảng/cột, không đổi dữ liệu gameplay.

-- CreateEnum
CREATE TYPE "ConfigStatus" AS ENUM ('DRAFT', 'VALIDATED', 'PUBLISHED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "config_versions" (
    "id" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "ConfigStatus" NOT NULL DEFAULT 'DRAFT',
    "payload" JSONB NOT NULL,
    "created_by" TEXT,
    "published_at" TIMESTAMP(3),
    "apply_scope" TEXT NOT NULL DEFAULT 'NEW_ACTIONS',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "config_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "config_versions_domain_version_key" ON "config_versions"("domain", "version");
CREATE INDEX "config_versions_domain_status_idx" ON "config_versions"("domain", "status");

-- Mỗi domain tối đa 1 bản PUBLISHED (Prisma không khai báo được partial unique index)
CREATE UNIQUE INDEX "config_versions_one_published" ON "config_versions"("domain") WHERE "status" = 'PUBLISHED';

-- AlterTable
ALTER TABLE "farm_plots" ADD COLUMN "config_version" INTEGER;
ALTER TABLE "animals" ADD COLUMN "config_version" INTEGER;

-- Cây đang trồng và chu kỳ đang chạy trước migration thuộc v1 (bản seed từ packages/game-config, cùng số hiện tại)
UPDATE "farm_plots" SET "config_version" = 1 WHERE "crop_key" IS NOT NULL;
UPDATE "animals" SET "config_version" = 1 WHERE "cycle_started_at" IS NOT NULL;
