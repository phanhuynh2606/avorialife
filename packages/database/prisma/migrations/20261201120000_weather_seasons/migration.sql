BEGIN;

ALTER TABLE "farm_plots" ADD COLUMN IF NOT EXISTS "weather_version" INTEGER;

-- Share the migration snapshot between the catalog and its first published crop config.
DO $$
DECLARE
    seasonal JSONB;
    current_crops RECORD;
BEGIN
    WITH varieties(key, name, season, seed_cost, grow_seconds, quantity, sell_price, xp) AS (
        VALUES
            ('peach_blossom', 'Hoa Đào Mini', 'SPRING', 120, 7200, 4, 65, 95),
            ('lotus', 'Sen Hồ Tây', 'SUMMER', 150, 9000, 4, 80, 115),
            ('green_rice', 'Cốm Làng Vòng', 'AUTUMN', 180, 10800, 5, 75, 130),
            ('daisy', 'Cúc Họa Mi', 'WINTER', 140, 7200, 4, 72, 100)
    ), items AS (
        INSERT INTO "item_definitions" ("id", "code", "name", "type", "sell_price_gold", "updated_at")
        SELECT gen_random_uuid()::text, 'seed_' || key, 'Hạt giống ' || name, 'SEED'::"ItemType", 0, CURRENT_TIMESTAMP FROM varieties
        UNION ALL
        SELECT gen_random_uuid()::text, 'crop_' || key, name, 'CROP'::"ItemType", sell_price, CURRENT_TIMESTAMP FROM varieties
        ON CONFLICT ("code") DO NOTHING
    )
    SELECT jsonb_object_agg('seed_' || key, jsonb_build_object(
        'code', 'seed_' || key, 'name', name, 'productCode', 'crop_' || key,
        'season', season, 'unlockLevel', 8, 'seedCostXu', seed_cost, 'growSeconds', grow_seconds,
        'harvestQuantity', quantity, 'sellXuPerUnit', sell_price, 'xpReward', xp
    )) INTO seasonal FROM varieties;

    SELECT * INTO current_crops FROM "config_versions"
    WHERE "domain" = 'crops' AND "status" = 'PUBLISHED'
    FOR UPDATE;
    -- A fresh DB seeds all crops at API startup. Preserve old version snapshots on existing DBs.
    IF FOUND AND NOT (current_crops.payload ?& ARRAY(SELECT jsonb_object_keys(seasonal))) THEN
        UPDATE "config_versions" SET "status" = 'ARCHIVED' WHERE "id" = current_crops.id;
        INSERT INTO "config_versions" ("id", "domain", "version", "status", "payload", "published_at")
        SELECT gen_random_uuid()::text, 'crops', MAX("version") + 1,
            'PUBLISHED', seasonal || current_crops.payload, CURRENT_TIMESTAMP
        FROM "config_versions" WHERE "domain" = 'crops';
    END IF;
END $$;

COMMIT;
