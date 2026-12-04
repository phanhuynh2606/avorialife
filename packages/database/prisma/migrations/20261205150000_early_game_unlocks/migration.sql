-- Publish config (ADR-026). Bếp và Shipper dùng snapshot đã publish; bản trống seed từ source.
DO $$
DECLARE
    current_config "config_versions"%ROWTYPE;
    next_payload JSONB;
    recipes JSONB := $recipes${
        "dish_banh_mi_nuong": {"code":"dish_banh_mi_nuong","name":"Bánh Mì Nướng","unlockLevel":2,"ingredients":[{"codes":["crop_wheat"],"quantity":3}],"cookSeconds":45,"energy":8,"sellXu":20,"xp":6},
        "dish_ca_rot_luoc": {"code":"dish_ca_rot_luoc","name":"Cà Rốt Luộc","unlockLevel":2,"ingredients":[{"codes":["crop_carrot"],"quantity":2}],"cookSeconds":60,"energy":10,"sellXu":26,"xp":8},
        "dish_canh_ca_chua": {"code":"dish_canh_ca_chua","name":"Canh Cà Chua","unlockLevel":4,"ingredients":[{"codes":["crop_tomato"],"quantity":2}],"cookSeconds":90,"energy":14,"sellXu":46,"xp":12},
        "dish_sinh_to_dau": {"code":"dish_sinh_to_dau","name":"Sinh Tố Dâu","unlockLevel":5,"ingredients":[{"codes":["crop_strawberry"],"quantity":2}],"cookSeconds":60,"energy":12,"sellXu":65,"xp":14},
        "dish_khoai_tay_chien": {"code":"dish_khoai_tay_chien","name":"Khoai Tây Chiên","unlockLevel":6,"ingredients":[{"codes":["crop_potato"],"quantity":2}],"cookSeconds":90,"energy":15,"sellXu":52,"xp":16},
        "dish_nuoc_ep_dua_hau": {"code":"dish_nuoc_ep_dua_hau","name":"Nước Ép Dưa Hấu","unlockLevel":8,"ingredients":[{"codes":["crop_watermelon"],"quantity":1}],"cookSeconds":60,"energy":16,"sellXu":78,"xp":18},
        "dish_keo_lac": {"code":"dish_keo_lac","name":"Kẹo Lạc","unlockLevel":9,"ingredients":[{"codes":["crop_peanut"],"quantity":2}],"cookSeconds":180,"energy":20,"sellXu":200,"xp":24},
        "dish_grilled_corn": {"code":"dish_grilled_corn","name":"Bắp Ngô Nướng","unlockLevel":3,"ingredients":[{"codes":["crop_corn"],"quantity":2}],"cookSeconds":60,"energy":12,"sellXu":25,"xp":15},
        "dish_egg_carrot": {"code":"dish_egg_carrot","name":"Trứng Chiên Cà Rốt","unlockLevel":7,"ingredients":[{"codes":["prod_egg","prod_duck_egg"],"quantity":1},{"codes":["crop_carrot"],"quantity":1}],"cookSeconds":90,"energy":15,"sellXu":40,"xp":25}
    }$recipes$::jsonb;
    recipe_key TEXT;
    next_story JSONB;
BEGIN
    SELECT * INTO current_config FROM "config_versions"
    WHERE "domain" = 'cooking' AND "status" = 'PUBLISHED'
    FOR UPDATE;

    IF FOUND THEN
        next_payload := current_config.payload || '{
            "unlockLevel": 2,
            "stovesByHouseTier": {"1": 1, "2": 1, "3": 2}
        }'::jsonb;
        -- Chỉ đổi cấp mở của hai món đã có; giá, nguyên liệu và các chỉnh sửa Admin khác được giữ.
        next_payload := jsonb_set(next_payload, '{recipes}', recipes || COALESCE(current_config.payload->'recipes', '{}'::jsonb));
        FOREACH recipe_key IN ARRAY ARRAY['dish_grilled_corn', 'dish_egg_carrot'] LOOP
            next_payload := jsonb_set(next_payload, ARRAY['recipes', recipe_key, 'unlockLevel'],
                recipes->recipe_key->'unlockLevel');
        END LOOP;

        IF next_payload IS DISTINCT FROM current_config.payload THEN
            UPDATE "config_versions" SET "status" = 'ARCHIVED' WHERE "id" = current_config.id;
            INSERT INTO "config_versions" ("id", "domain", "version", "status", "payload", "published_at")
            SELECT gen_random_uuid()::text, 'cooking', MAX("version") + 1, 'PUBLISHED', next_payload, CURRENT_TIMESTAMP
            FROM "config_versions" WHERE "domain" = 'cooking';
        END IF;
    END IF;

    SELECT * INTO current_config FROM "config_versions"
    WHERE "domain" = 'shipper' AND "status" = 'PUBLISHED'
    FOR UPDATE;

    IF FOUND THEN
        next_payload := current_config.payload || jsonb_build_object(
            'unlockLevel', 5,
            'advancedUnlockLevel', COALESCE(current_config.payload->'advancedUnlockLevel',
                to_jsonb(GREATEST(18, (current_config.payload->>'unlockLevel')::int))),
            'bikeOrders', '{"routeMeters": {"min": 80, "max": 450}, "maxFeeXu": 60}'::jsonb
        );
        IF next_payload IS DISTINCT FROM current_config.payload THEN
            UPDATE "config_versions" SET "status" = 'ARCHIVED' WHERE "id" = current_config.id;
            INSERT INTO "config_versions" ("id", "domain", "version", "status", "payload", "published_at")
            SELECT gen_random_uuid()::text, 'shipper', MAX("version") + 1, 'PUBLISHED', next_payload, CURRENT_TIMESTAMP
            FROM "config_versions" WHERE "domain" = 'shipper';
        END IF;
    END IF;

    SELECT * INTO current_config FROM "config_versions"
    WHERE "domain" = 'quest' AND "status" = 'PUBLISHED'
    FOR UPDATE;

    -- Bản legacy thiếu story dùng default của schema khi đọc. Chỉ sửa hai nhiệm vụ nếu đã lưu story.
    IF FOUND AND jsonb_typeof(current_config.payload->'story') = 'array' THEN
        SELECT COALESCE(jsonb_agg(
            CASE
                WHEN step->>'code' = 'S01' THEN step || '{
                    "name": "Ổ bánh mì cho Bà Tư",
                    "deliver": [{"itemCode": "dish_banh_mi_nuong", "quantity": 1}]
                }'::jsonb
                WHEN step->>'code' = 'S04'
                    AND NOT (COALESCE(step->'objectives', '[]'::jsonb) @> '[{"event": "fish_catch"}]'::jsonb)
                THEN jsonb_set(step, '{objectives}', COALESCE(step->'objectives', '[]'::jsonb) || '[{"event": "fish_catch", "target": 1}]'::jsonb)
                ELSE step
            END ORDER BY position), '[]'::jsonb)
        INTO next_story
        FROM jsonb_array_elements(current_config.payload->'story') WITH ORDINALITY AS story(step, position);

        next_payload := jsonb_set(current_config.payload, '{story}', next_story);
        IF next_payload IS DISTINCT FROM current_config.payload THEN
            UPDATE "config_versions" SET "status" = 'ARCHIVED' WHERE "id" = current_config.id;
            INSERT INTO "config_versions" ("id", "domain", "version", "status", "payload", "published_at")
            SELECT gen_random_uuid()::text, 'quest', MAX("version") + 1, 'PUBLISHED', next_payload, CURRENT_TIMESTAMP
            FROM "config_versions" WHERE "domain" = 'quest';
        END IF;
    END IF;
END $$;
