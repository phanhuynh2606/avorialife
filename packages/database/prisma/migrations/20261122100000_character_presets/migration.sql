-- DropForeignKey
ALTER TABLE "character_equipment" DROP CONSTRAINT "character_equipment_character_id_fkey";

-- AlterTable
ALTER TABLE "characters" DROP COLUMN "face_expression",
DROP COLUMN "gender",
DROP COLUMN "hair_color",
DROP COLUMN "hair_style",
DROP COLUMN "skin_tone",
ADD COLUMN     "colors" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "preset" VARCHAR(32) NOT NULL DEFAULT 'male_01',
ADD COLUMN     "preset_changed_at" TIMESTAMPTZ(3);

-- DropTable
DROP TABLE "character_equipment";

-- DropEnum
DROP TYPE "Gender";

-- CreateTable
CREATE TABLE "player_presets" (
    "player_id" TEXT NOT NULL,
    "preset" VARCHAR(32) NOT NULL,
    "acquired_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_presets_pkey" PRIMARY KEY ("player_id","preset")
);

-- AddForeignKey
ALTER TABLE "player_presets" ADD CONSTRAINT "player_presets_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE;

