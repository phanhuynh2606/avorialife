ALTER TABLE "pets"
  ADD COLUMN "accessories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "accessory" TEXT;
