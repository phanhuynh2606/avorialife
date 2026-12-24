-- Nhân vật chỉ còn dùng `outfit` (nam/nữ nằm trong outfit.body). Dữ liệu cũ đã chuyển và sao lưu ngày 24/12/2026.
-- Dừng lại nếu còn nhân vật đã chọn ngoại hình mà chưa có bộ đồ, tránh mất nam/nữ của người chơi.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "characters" WHERE "appearance_set_at" IS NOT NULL AND "outfit" IS NULL) THEN
    RAISE EXCEPTION 'Còn nhân vật chưa chuyển sang outfit';
  END IF;
END $$;

DROP TABLE "player_presets";

ALTER TABLE "characters"
  DROP COLUMN "preset",
  DROP COLUMN "colors",
  DROP COLUMN "preset_changed_at";
