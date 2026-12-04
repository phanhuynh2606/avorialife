-- Publish config (ADR-026): phí đăng ký Shipper 100 Xu cho người mới cấp 5; cốt truyện S03 thêm 1 ca làm thêm, S06 thêm 1 đơn Shipper.
BEGIN;

DO $$
DECLARE
    current_config "config_versions"%ROWTYPE;
    next_payload JSONB;
    next_story JSONB;
BEGIN
    SELECT * INTO current_config FROM "config_versions"
    WHERE "domain" = 'shipper' AND "status" = 'PUBLISHED'
    FOR UPDATE;

    IF FOUND THEN
        next_payload := current_config.payload || '{"registrationFeeXu": 100}'::jsonb;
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

    -- Mục mới thêm cuối mảng objectives để tiến độ các mục cũ (steps[i]) của người đang làm không lệch.
    IF FOUND AND jsonb_typeof(current_config.payload->'story') = 'array' THEN
        SELECT COALESCE(jsonb_agg(
            CASE
                WHEN step->>'code' = 'S03'
                    AND NOT (COALESCE(step->'objectives', '[]'::jsonb) @> '[{"event": "job_done"}]'::jsonb)
                THEN jsonb_set(step, '{objectives}', COALESCE(step->'objectives', '[]'::jsonb) || '[{"event": "job_done", "target": 1}]'::jsonb)
                WHEN step->>'code' = 'S06'
                    AND NOT (COALESCE(step->'objectives', '[]'::jsonb) @> '[{"event": "ship_done"}]'::jsonb)
                THEN jsonb_set(step, '{objectives}', COALESCE(step->'objectives', '[]'::jsonb) || '[{"event": "ship_done", "target": 1}]'::jsonb)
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

COMMIT;
