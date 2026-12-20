# UPG-04 · BXH tuần cá nhân — Nông dân chăm chỉ, Cao thủ Cung Giải Trí và huy hiệu bảng tên

[Task Notion](https://app.notion.com/p/42cc49753825816aaff7c39a7b511218) · [Báo cáo ngày 21/12](../../../reports/2026-12-21.md#upg-04--bxh-tuần-cá-nhân-nông-dân-chăm-chỉ-cao-thủ-cung-giải-trí-và-huy-hiệu-bảng-tên)

Ảnh chụp ngày 21/12/2026 bằng Chrome headless qua CDP (cổng debug 9343, `--user-data-dir` riêng, đóng bằng `Browser.close`). Dev server `next dev -p 3314`, tắt theo PID sau khi chụp. Dữ liệu BXH là JSON giả gửi qua `Fetch.fulfillRequest` cho `v1/leaderboards/:board` và `v1/shipper/leaderboard`; người chơi khác trong ảnh bảng tên là 4 người giả gửi qua lệnh `remotes` của bridge.

Hai trang lab tạm `/lab/upg04` (app Crab) và `/lab/upg04/badges` (cảnh phố chỉ có `GameCanvas`) đã xoá trước khi commit. Console chỉ có cảnh báo cũ của cảnh phố (`THREE.Clock`, `AssetProgress` setState khi render); app Crab không lỗi. Không tràn ngang ở 1366 và 375.

## Máy tính 1366×768 — app Crab, ba tab BXH

| Tab Nông dân                                   | Tab Cung Giải Trí                                  | Tab Vua Shipper (giữ nguyên)              |
| ---------------------------------------------- | -------------------------------------------------- | ----------------------------------------- |
| ![BXH Nông dân chăm chỉ](crab-farmer-1366.png) | ![BXH Cao thủ Cung Giải Trí](crab-arcade-1366.png) | ![BXH Vua Shipper](crab-shipper-1366.png) |

## Điện thoại 375×667 (DPR 2, cảm ứng) — app Crab trong điện thoại

| Tab Nông dân                                          | Tab Cung Giải Trí                                          |
| ----------------------------------------------------- | ---------------------------------------------------------- |
| ![BXH Nông dân trên điện thoại](phone-farmer-375.png) | ![BXH Cung Giải Trí trên điện thoại](phone-arcade-375.png) |

Năm tab của app xếp 3 + 2 (`apps.css`, chỉ trong `.ph-inline-body[data-phone-app="crab"] .gpn .lg-seg`); trước khi sửa, lưới 5 cột rộng 42 px cắt nhãn thành "Nôn/g/dân" và "Cun/g/Giải Trí".

## Huy hiệu trên bảng tên 3D

| 1366×768                                               | 375×667                                                               |
| ------------------------------------------------------ | --------------------------------------------------------------------- |
| ![Bảng tên với ba loại huy hiệu](name-badges-1366.png) | ![Bảng tên với ba loại huy hiệu trên điện thoại](name-badges-375.png) |

## Điều ảnh cho thấy

- Cùng một khuôn bảng tên: **"Lan · Top 3 Nông dân"** (viền xanh lá), **"Hùng · Top 1 Cung Giải Trí"** (viền tím), **"Bình · Vua Shipper #2"** (viền vàng, giữ nguyên); **"Mai"** không có huy hiệu nên không có viền màu. Chữ huy hiệu không dùng emoji, cùng dạng "Vua Shipper #N".
- Bảng tên lấy `weeklyBadge` do realtime gửi (mỗi người tối đa một huy hiệu, đã xếp ưu tiên); máy chủ cũ chưa gửi thì vẫn vẽ Vua Shipper theo `shipperWeeklyRank`.
- Bảng BXH: tên bảng, khoảng tuần theo giờ Việt Nam, cách tính điểm và luật hoà điểm, hạng của chính mình ("Bạn đứng hạng 23 với 64 lần thu hoạch"), luật huy hiệu Top 10 và ghi chú "chỉ danh dự, không có thưởng", rồi danh sách "Hạng N · Tên" kèm số điểm có nhãn đơn vị.
