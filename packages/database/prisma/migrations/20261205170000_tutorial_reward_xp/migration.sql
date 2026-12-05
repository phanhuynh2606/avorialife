-- Publish config (ADR-026): bản quest Published thiếu rewardXp của nhiệm vụ tân thủ (thêm vào code 23/11) nên người mới kẹt Cấp 1 ở bước 5.
-- Chỉ điền bước đang thiếu XP; số Admin đã sửa được giữ.
DO $$
DECLARE
    current_config "config_versions"%ROWTYPE;
    next_payload JSONB;
    xp JSONB := '{"tut_plant": 20, "tut_care": 20, "tut_harvest": 25, "tut_sell": 25}'::jsonb;
BEGIN
    SELECT * INTO current_config FROM "config_versions"
    WHERE "domain" = 'quest' AND "status" = 'PUBLISHED'
    FOR UPDATE;

    IF NOT FOUND OR jsonb_typeof(current_config.payload->'tutorial') IS DISTINCT FROM 'array' THEN RETURN; END IF;

    next_payload := jsonb_set(current_config.payload, '{tutorial}', (
        SELECT COALESCE(jsonb_agg(
            CASE
                WHEN NOT (step ? 'rewardXp') AND xp ? (step->>'code')
                THEN step || jsonb_build_object('rewardXp', xp->(step->>'code'))
                ELSE step
            END ORDER BY position), '[]'::jsonb)
        FROM jsonb_array_elements(current_config.payload->'tutorial') WITH ORDINALITY AS t(step, position)
    ));

    IF next_payload IS DISTINCT FROM current_config.payload THEN
        UPDATE "config_versions" SET "status" = 'ARCHIVED' WHERE "id" = current_config.id;
        INSERT INTO "config_versions" ("id", "domain", "version", "status", "payload", "published_at")
        SELECT gen_random_uuid()::text, 'quest', MAX("version") + 1, 'PUBLISHED', next_payload, CURRENT_TIMESTAMP
        FROM "config_versions" WHERE "domain" = 'quest';
    END IF;
END $$;
