-- M20 Backfill last_active_at (task 59): trước M19 không ai ghi cột này nên nó = ngày tạo tài khoản; không backfill thì mọi tài khoản > 3 ngày nhận quà hồi hương ngay sau deploy. Chỉ ghi đè dữ liệu cũ vô nghĩa, không cần rollback.
UPDATE "players" SET "last_active_at" = CURRENT_TIMESTAMP;
