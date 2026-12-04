BEGIN;

-- Sync untouched auto-seeded v1 characters config so existing DBs hide Nam 2 / Nu 2
-- and enable female_01 recolor + tailor outfits without overwriting Admin-edited versions.
-- Rollback: set the inserted version status = 'ARCHIVED' and restore version 1 status = 'PUBLISHED'.
DO $$
DECLARE
    current_chars RECORD;
    next_payload JSONB := $json${
      "presets": {
        "male_01": {
          "name": "Nam",
          "gender": "male",
          "recolor": true,
          "defaultColors": { "top": "#476991", "bottom": "#414349", "hair": "#2a211d" },
          "priceXu": 0,
          "unlockLevel": 1,
          "enabled": true
        },
        "male_02": {
          "name": "Nam 2",
          "gender": "male",
          "recolor": false,
          "defaultColors": { "top": "#f4f1ea", "bottom": "#2b3550", "hair": "#2a211d" },
          "priceXu": 0,
          "unlockLevel": 1,
          "enabled": false
        },
        "male_01_aodai": {
          "name": "Áo Dài Nam",
          "gender": "male",
          "basePreset": "male_01",
          "recolor": false,
          "defaultColors": { "top": "#2b6f8a", "bottom": "#3a3a3d", "hair": "#2a211d" },
          "priceXu": 1200,
          "unlockLevel": 6,
          "enabled": true
        },
        "female_01": {
          "name": "Nữ",
          "gender": "female",
          "recolor": true,
          "defaultColors": { "top": "#ae94bd", "bottom": "#45404a", "hair": "#2a211d" },
          "priceXu": 0,
          "unlockLevel": 1,
          "enabled": true
        },
        "female_01_aodai": {
          "name": "Áo Dài Nữ",
          "gender": "female",
          "basePreset": "female_01",
          "recolor": false,
          "defaultColors": { "top": "#8c1d24", "bottom": "#e5d1a7", "hair": "#2a211d" },
          "priceXu": 1200,
          "unlockLevel": 6,
          "enabled": true
        },
        "female_02": {
          "name": "Nữ 2",
          "gender": "female",
          "recolor": false,
          "defaultColors": { "top": "#b8e3cc", "bottom": "#2f4f8a", "hair": "#2a211d" },
          "priceXu": 0,
          "unlockLevel": 1,
          "enabled": false
        }
      },
      "defaultPreset": "male_01",
      "change": { "costXu": 0, "cooldownSec": 0 }
    }$json$::jsonb;
BEGIN
    SELECT * INTO current_chars FROM "config_versions"
    WHERE "domain" = 'characters' AND "status" = 'PUBLISHED'
    FOR UPDATE;

    IF FOUND AND current_chars.version = 1 AND current_chars.created_by IS NULL AND (
        COALESCE((current_chars.payload->'presets'->'male_02'->>'enabled')::boolean, false)
        OR COALESCE((current_chars.payload->'presets'->'female_02'->>'enabled')::boolean, false)
        OR current_chars.payload->'presets'->'male_01'->>'name' = 'Nam 1'
        OR NOT (current_chars.payload->'presets' ? 'female_01_aodai')
    ) THEN
        UPDATE "config_versions" SET "status" = 'ARCHIVED' WHERE "id" = current_chars.id;
        INSERT INTO "config_versions" ("id", "domain", "version", "status", "payload", "published_at")
        SELECT gen_random_uuid()::text, 'characters', MAX("version") + 1, 'PUBLISHED', next_payload, CURRENT_TIMESTAMP
        FROM "config_versions" WHERE "domain" = 'characters';
    END IF;
END $$;

COMMIT;
