ALTER TABLE "player_vehicles"
  ADD COLUMN "plate_prefix" TEXT,
  ADD COLUMN "plate_number" TEXT,
  ADD COLUMN "registered_at" TIMESTAMP(3),
  ADD CONSTRAINT "vehicle_plate_complete" CHECK (
    num_nonnulls(plate_prefix, plate_number, registered_at) = 0 OR
    (num_nonnulls(plate_prefix, plate_number, registered_at) = 3 AND
     plate_number ~ '^[0-9]{5}$' AND plate_prefix ~ '^(29-(MĐ|H|E)[1-9]|30[A-Z])$')
  );
CREATE UNIQUE INDEX "player_vehicles_plate_prefix_plate_number_key"
  ON "player_vehicles" ("plate_prefix", "plate_number");
-- Keep the global reservation in sync with isExclusivePlate.
CREATE UNIQUE INDEX "vehicle_plate_exclusive" ON "player_vehicles" ("plate_number")
  WHERE plate_number ~ '([0-9])\1{3}$' OR plate_number IN ('12345','56789','68686','86868');
