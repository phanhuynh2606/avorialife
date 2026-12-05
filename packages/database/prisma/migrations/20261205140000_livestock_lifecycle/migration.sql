-- Không BEGIN/COMMIT: Prisma đã gói cả file trong một transaction; BEGIN riêng làm lỗi thật bị che bởi "transaction is aborted".
ALTER TABLE "animals"
    ADD COLUMN IF NOT EXISTS "cycles_done" INTEGER NOT NULL DEFAULT 0 CHECK ("cycles_done" >= 0);

CREATE TABLE IF NOT EXISTS "livestock_butcher_receipts" (
    "player_id" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "key" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    PRIMARY KEY ("player_id", "key")
);

-- Keep historical cycle data available while new fish batches use the MEAT config.
DO $$
DECLARE
    current_livestock RECORD;
    next_livestock JSONB;
    species_key TEXT;
    fish JSONB;
    lifespan JSONB := $lifespan${
        "CHICKEN": {"lifespanCycles": 6, "oldMeat": {"code": "meat_chicken", "name": "Thịt Gà", "sellXu": 45, "quantity": 1}},
        "DUCK": {"lifespanCycles": 6, "oldMeat": {"code": "meat_duck", "name": "Thịt Vịt", "sellXu": 55, "quantity": 1}},
        "COW": {"lifespanCycles": 8, "oldMeat": {"code": "meat_beef", "name": "Thịt Bò", "sellXu": 60, "quantity": 3}}
    }$lifespan$::jsonb;
BEGIN
    SELECT * INTO current_livestock FROM "config_versions"
    WHERE "domain" = 'livestock' AND "status" = 'PUBLISHED'
    FOR UPDATE;

    IF NOT FOUND THEN RETURN; END IF;
    next_livestock := current_livestock.payload;
    FOR species_key IN SELECT jsonb_object_keys(lifespan) LOOP
        IF next_livestock->species_key->>'kind' = 'PRODUCE' THEN
            next_livestock := jsonb_set(next_livestock, ARRAY[species_key],
                (lifespan->species_key) || (next_livestock->species_key));
        END IF;
    END LOOP;

    IF next_livestock->'FISH'->>'kind' = 'PRODUCE' THEN
        UPDATE "animals" SET "config_version" = current_livestock.version
        WHERE "species" = 'FISH' AND "config_version" IS NULL
            AND ("cycle_started_at" IS NOT NULL OR "pending_cycles" > 0);

        fish := ((current_livestock.payload->'FISH') - 'product') || jsonb_build_object(
            'kind', 'MEAT', 'cycleMinutes', 120, 'feedPerCycle', 2, 'xpPerCycle', 90,
            'meat', jsonb_build_object('wholeXu', 215, 'cut',
                (current_livestock.payload->'FISH'->'product') || '{"quantity": 4}'::jsonb)
        );
        next_livestock := jsonb_set(next_livestock, '{FISH}', fish);
    END IF;

    IF next_livestock IS DISTINCT FROM current_livestock.payload THEN
        UPDATE "config_versions" SET "status" = 'ARCHIVED' WHERE "id" = current_livestock.id;
        INSERT INTO "config_versions" ("id", "domain", "version", "status", "payload", "published_at")
        SELECT gen_random_uuid()::text, 'livestock', MAX("version") + 1, 'PUBLISHED',
            next_livestock, CURRENT_TIMESTAMP
        FROM "config_versions" WHERE "domain" = 'livestock';
    END IF;
END $$;

-- Existing Published recipes win on key conflicts. Fresh databases seed from game-config.
DO $$
DECLARE
    current_cooking RECORD;
    next_cooking JSONB;
    recipes JSONB := $recipes${
        "dish_ga_luoc": {
            "code": "dish_ga_luoc", "name": "Gà Luộc Lá Chanh", "unlockLevel": 15,
            "ingredients": [{"codes": ["meat_chicken"], "quantity": 1}, {"codes": ["crop_onion"], "quantity": 1}],
            "cookSeconds": 180, "energy": 20, "sellXu": 80, "xp": 45
        },
        "dish_vit_om": {
            "code": "dish_vit_om", "name": "Vịt Om Cà Rốt", "unlockLevel": 16,
            "ingredients": [{"codes": ["meat_duck"], "quantity": 1}, {"codes": ["crop_carrot"], "quantity": 2}],
            "cookSeconds": 210, "energy": 22, "sellXu": 95, "xp": 55
        },
        "dish_bo_xao": {
            "code": "dish_bo_xao", "name": "Bò Xào Cà Chua", "unlockLevel": 17,
            "ingredients": [{"codes": ["meat_beef"], "quantity": 1}, {"codes": ["crop_tomato"], "quantity": 1}],
            "cookSeconds": 180, "energy": 22, "sellXu": 100, "xp": 60
        },
        "dish_thit_kho": {
            "code": "dish_thit_kho", "name": "Thịt Kho Trứng", "unlockLevel": 18,
            "ingredients": [{"codes": ["meat_pork"], "quantity": 1}, {"codes": ["prod_egg", "prod_duck_egg"], "quantity": 1}],
            "cookSeconds": 240, "energy": 26, "sellXu": 125, "xp": 80
        }
    }$recipes$::jsonb;
BEGIN
    SELECT * INTO current_cooking FROM "config_versions"
    WHERE "domain" = 'cooking' AND "status" = 'PUBLISHED'
    FOR UPDATE;

    IF NOT FOUND THEN RETURN; END IF;
    next_cooking := jsonb_set(current_cooking.payload, '{recipes}', recipes || COALESCE(current_cooking.payload->'recipes', '{}'::jsonb));
    IF next_cooking IS DISTINCT FROM current_cooking.payload THEN
        UPDATE "config_versions" SET "status" = 'ARCHIVED' WHERE "id" = current_cooking.id;
        INSERT INTO "config_versions" ("id", "domain", "version", "status", "payload", "published_at")
        SELECT gen_random_uuid()::text, 'cooking', MAX("version") + 1, 'PUBLISHED', next_cooking, CURRENT_TIMESTAMP
        FROM "config_versions" WHERE "domain" = 'cooking';
    END IF;
END $$;
