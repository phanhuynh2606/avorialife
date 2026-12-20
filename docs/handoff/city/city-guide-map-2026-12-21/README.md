# Bản đồ Local Guide: thẻ địa điểm và ghim nhiều chặng (UPG-11)

[Task Notion](https://app.notion.com/p/42cc4975382581f68464c87e3c931fe4) · [Báo cáo ngày 21/12](../../../reports/2026-12-21.md)

Ảnh chụp ngày 21/12/2026 trên Chrome 159 qua CDP, dev server `next dev -p 3300`, máy chủ dev. Trang chụp là trang lab tạm chỉ dựng `CityPoiNav` với bridge rỗng (đã xoá, không nằm trong commit), người chơi đứng ở Cổng Hàng Trống. Kích thước khung: máy tính 1366×768, điện thoại dọc 375×667 và ngang 667×375 (DPR 2). Console không có lỗi ở cả ba khung.

## Thẻ địa điểm

| Ảnh | Nội dung |
| --- | --- |
| [Máy tính](desktop-1-card.jpg) | Chưa có lộ trình: Giờ mở (Bà Tư có mặt cả ngày · đang có mặt), Dịch vụ, Mẹo, Văn hoá; nút Chỉ đường và Thêm chặng. |
| [Đã đủ 3 ghim](desktop-4-card-full.jpg) | Nút Thêm chặng tắt, lý do ghi ngay trong thẻ. |
| [Điện thoại dọc](mobile-3-card-full.jpg) | Thẻ thu gọn 331×230 px; mẹo và văn hoá nằm sau nút Xem mẹo và chú thích. |
| [Điện thoại dọc, đã mở thêm](mobile-3b-card-full-more.jpg) | Thẻ 315 px, vẫn không chạm dải Lộ trình (đáy thẻ 468 px, dải bắt đầu 534 px). |
| [Điện thoại ngang](landscape-1-card.jpg) | Nút xếp thành cột bên phải, nút đóng ở cột riêng. |

## Lộ trình nhiều chặng

| Ảnh | Nội dung |
| --- | --- |
| [Chặng 2](desktop-3-card-stop2.jpg) | Thẻ của điểm đã ghim ở chặng 2 (nhãn Chặng 2, nút Bỏ chặng); bản đồ có số ghim và nét đứt các chặng sau; dải Lộ trình ở đáy. |
| [Toàn khu](desktop-5b-trip-overview.jpg) | Quán Trà Đá Bà Tư → Chợ Trời Hoa Sữa → Tiệm May Chị Lan. |
| [HUD máy tính](desktop-6-hud.jpg) | Thẻ tuyến ghi "Lộ trình 3 chặng", minimap có số ghim. |
| [Điện thoại dọc, vừa tải lại trang](mobile-1-trip-map.jpg) | Ba ghim khôi phục từ `localStorage`, tự dẫn tiếp chặng đầu. |
| [Điện thoại dọc, chặng đang dẫn](mobile-2-card-lead.jpg) | Thẻ có nhãn Chặng 1 và nút Bỏ chặng. |
| [HUD điện thoại dọc](mobile-4-hud.jpg) | Lộ trình 3 chặng, tên điểm xuống dòng. |
| [Điện thoại ngang](landscape-2-trip-map.jpg) | Dải Lộ trình một hàng (50 px), ghim cuộn ngang. |
| [HUD điện thoại ngang, có lộ trình](landscape-3-hud.jpg) | Thẻ lộ trình còn tên, số chặng nữa (+1) và quãng đường; cột bản đồ nhỏ dừng ở 351 px trên màn cao 375 px. Chụp trên trang lab, chưa kiểm trong `/play`. |
| [HUD điện thoại ngang, đích đơn lẻ](landscape-4-hud-single.jpg) | Thẻ lộ trình không có lộ trình nhiều chặng, vẫn vừa màn. |

## Sửa sau review (commit thứ hai)

- Nét đứt các chặng sau dùng tuyến đi bộ cố định, chỉ tính lại khi đổi ghim. Trên trang lab, bấm lên rồi xuống xe: 4 nét đứt (bản đồ lớn và minimap) không đổi; với mã cũ thì đổi theo kiểu xe.
- Ở màn cao tối đa 500 px: thẻ lộ trình trên HUD ẩn dòng "Lộ trình" và ETA, thay bằng số chặng nữa cạnh tên; chân minimap gọn một hàng; cột bản đồ nhỏ có `max-height` theo màn hình.

## Chưa kiểm tra

- Chưa mở `/play` thật vì máy không chạy API và database: app Bản đồ trên iPhone, luồng đơn Crab và việc làm chưa xem trực quan.
- Chưa thử trên điện thoại thật.
