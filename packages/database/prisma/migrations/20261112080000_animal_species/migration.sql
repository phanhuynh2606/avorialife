-- Vịt chung chuồng gà + ao cá (task 44, ADR-032). Chỉ thêm; loài của con cũ lấy theo loại chuồng
ALTER TYPE "BarnType" ADD VALUE 'FISH';

CREATE TYPE "AnimalSpecies" AS ENUM ('CHICKEN', 'DUCK', 'COW', 'PIG', 'FISH');

ALTER TABLE "animals" ADD COLUMN "species" "AnimalSpecies";
UPDATE "animals" a SET "species" = b."type"::text::"AnimalSpecies" FROM "barns" b WHERE b."id" = a."barn_id";
ALTER TABLE "animals" ALTER COLUMN "species" SET NOT NULL;
