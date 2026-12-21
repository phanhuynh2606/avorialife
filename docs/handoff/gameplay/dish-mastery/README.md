# Tinh thông món ăn · 21/12/2026

## Quy tắc

Bếp và Sổ khám phá → Sổ sưu tập · Món ăn đọc số lượt nhận món của từng người từ `CollectionEntry`. Mốc mặc định 50/200/600, giảm 3/6/10% thời gian gốc, làm tròn lên giây. Admin chỉnh sáu số trong nhóm Bếp. Mẻ mới dùng bậc tại lúc đặt lò, thanh tiến độ mẻ cũ dùng giờ bắt đầu và kết thúc đã lưu. Không thêm Xu hoặc XP. Nhận món Vàng mở danh hiệu Đầu bếp vàng trong giao dịch nhận. Người đủ từ trước mở Sổ để nhận danh hiệu, không cần chạy backfill.

## Đo thu nhập

Dùng `simulateFarm` trong economy-sim với cấu hình mặc định, cấp 2–50, phiên 1/2/8 giờ, nắng và mưa. Mỗi kịch bản chọn cây cho Xu ròng cao nhất theo mô hình sẵn có, tính cả chuồng, thức ăn, nguyên liệu, nấu và bán. So cùng cấp, thời tiết và thời lượng, giả định đã đạt Vàng tất cả món từ đầu phiên. Chỉ tính phiên gốc có doanh thu món nấu và Xu ròng dương. Đây là phép thử năng suất sau khi đạt bậc, chưa đo tốc độ lên bậc hoặc thay đổi hành vi giao dịch giữa người chơi.

| Giảm ở Vàng | Phiên vượt 8% | Tăng lớn nhất | Trường hợp | Xu ròng/giờ trước → sau |
| --- | --- | --- | --- | --- |
| 15% | 2/286 | 9,68% | Cấp 18 và 19, 2 giờ mưa | 1.972,83 → 2.163,83 |
| 10% | 0/286 | 3,12% | Cấp 19, 8 giờ mưa | 1.788,21 → 1.844,08 |

Chọn phương án 3/6/10% theo ngưỡng 8% đã duyệt. Không thay giá bán hoặc sản lượng.

### Chạy lại

Tại thư mục gốc chạy `pnpm --filter @avoria/economy-sim... -r build`. Chạy đoạn sau trong tiến trình Node riêng ở thư mục gốc. Đoạn này chỉ sửa công thức trong bộ nhớ tiến trình mô phỏng và luôn tính từ thời gian gốc.

```js
const { simulateFarm } = require("./tools/economy-sim/dist/shipper-economy");
const { CONFIG } = require("./tools/economy-sim/dist/scenario");
const { cookingSeconds } = require("./packages/game-config/dist");
const recipes = Object.values(CONFIG.cooking.recipes);
const times = recipes.map(r => r.cookSeconds);
const rows = [];
for (const hours of [1, 2, 8]) for (const rainy of [false, true]) {
  for (let level = 2; level <= 50; level++) {
    const [base, gold, lower] = [0, 15, 10].map(p => {
      recipes.forEach((r, i) => r.cookSeconds = cookingSeconds(times[i], p));
      return simulateFarm(level, hours, rainy);
    });
    if (base.xu > 0 && base.earned["Món nấu"]) rows.push({
      level, hours, rainy, base: base.xu / hours,
      gold: gold.xu / hours, lower: lower.xu / hours,
      p: 100 * (gold.xu / base.xu - 1), q: 100 * (lower.xu / base.xu - 1),
    });
  }
}
for (const key of ["p", "q"])
  console.log(rows.length, rows.filter(r => r[key] > 8).length,
    rows.sort((a, b) => b[key] - a[key])[0]);
```

## Kiểm tra

- Playwright Chrome với thành phần thật và dữ liệu mẫu bốn món, kiểm tra thanh tiến độ 50% theo giờ mẻ cũ, mở mục Món ăn bằng Enter hoặc chạm và kiểm tra không tràn ngang. [Bếp 1366](kitchen1366.jpg) · [Bếp 375](kitchen375.jpg) · [Sổ 1366](book1366.jpg) · [Sổ 375](book375.jpg).
- Đặt `KITCHEN_TEST_DATABASE_URL` trỏ PostgreSQL dev đã có schema và chạy `pnpm exec vitest run apps/api/test/dish-mastery.db.spec.ts`. Dùng tài khoản tạm và rollback giao dịch sau bài kiểm tra. Không cần migration.
