-- AlterTable
ALTER TABLE "players" ADD COLUMN     "energy_updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;


-- Thể lực luôn trong [0, max_energy]; mốc hồi khởi tạo từ updated_at cho người chơi đang có
UPDATE "players" SET "energy_updated_at" = "updated_at";
ALTER TABLE "players" ADD CONSTRAINT "players_energy_range" CHECK ("energy" >= 0 AND "energy" <= "max_energy");
