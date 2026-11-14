-- Additive: existing appearances remain unconfirmed until the player creates one.
ALTER TABLE "characters" ADD COLUMN "appearance_set_at" TIMESTAMPTZ(3);
CREATE TABLE "character_equipment" (
  "character_id" TEXT NOT NULL, "slot" VARCHAR(16) NOT NULL,
  "item_code" VARCHAR(64) NOT NULL, "color" VARCHAR(7) NOT NULL,
  CONSTRAINT "character_equipment_pkey" PRIMARY KEY ("character_id", "slot"),
  CONSTRAINT "character_equipment_character_id_fkey" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "character_equipment_slot_check" CHECK ("slot" IN ('top','bottom','shoes','hat')),
  CONSTRAINT "character_equipment_color_check" CHECK ("color" ~ '^#[0-9a-fA-F]{6}$')
);
