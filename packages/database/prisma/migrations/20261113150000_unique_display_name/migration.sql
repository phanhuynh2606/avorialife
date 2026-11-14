-- Tên nhân vật là duy nhất toàn server, không phân biệt hoa thường ("Ông Tư" = "ông tư").
-- Bản trùng có sẵn: giữ người tạo sớm nhất, người sau được thêm đuôi " #<4 ký tự cuối ID>" để vẫn đọc ra tên cũ.
UPDATE "players" p
SET "display_name" = left(p."display_name", 10) || ' #' || right(p."username", 4)
FROM (
  SELECT "id", row_number() OVER (PARTITION BY lower("display_name") ORDER BY "created_at", "id") AS rn
  FROM "players"
) d
WHERE p."id" = d."id" AND d.rn > 1;

-- Prisma không mô tả được chỉ mục theo biểu thức; P2002 trả target "players_display_name_lower_key"
CREATE UNIQUE INDEX "players_display_name_lower_key" ON "players" (lower("display_name"));
