# Menu quán Trà Đá Bà Tư: gọi món và ngồi cùng bạn (UPG-08)

[Task Notion](https://app.notion.com/p/42cc4975382581a79e00ca3241988ddc) · [Báo cáo ngày 21/12](../../../reports/2026-12-21.md)

Ảnh chụp ngày 21/12/2026 trên Chrome 159 (headless) qua CDP (cổng debug 9337, `--user-data-dir` riêng, đóng bằng `Browser.close`), dev server `next dev -p 3312` đã tắt theo PID. Trang chụp là trang lab tạm `/lab/upg08` chỉ dựng `CityPoiSheet` và `PlayToast` (đã xoá, không nằm trong commit). API giả bằng `window.fetch` cho `v1/city/affinity` và `v1/city/rest/start`; Trà chanh trả `companion: { name: "Lan" }`, các món khác trả `null`. Dòng nút xám trên cùng là nút đổi trạng thái của trang lab; vòng chữ N góc trái là chỉ báo dev của Next.js, không có trong bản build. Kích thước khung: máy tính 1366×768, điện thoại dọc 375×667 (DPR 2, cảm ứng). Console không có lỗi; không tràn ngang hay dọc ở ảnh nào (kích thước tài liệu bằng khung, thân các bảng không cần cuộn); số đo trong [report.json](report.json).

## Bảng quán và menu 3 món

| Ảnh | Nội dung |
| --- | --- |
| [Máy tính](desktop-1-poi.jpg) · [Điện thoại](mobile-1-poi.jpg) | Bảng Quán Trà Đá Bà Tư: nút `Gọi món (5–15 Xu · 10 phút ×2)` thay nút Uống trà đá cũ; dòng Độ thân và nút Nói chuyện với Bà Tư giữ nguyên. |
| [Máy tính](desktop-2-menu.jpg) · [Điện thoại](mobile-2-menu.jpg) | Menu Trà Đá Bà Tư: dòng nhắc ngồi cùng bạn (+3 Thể lực) và trần 60 phút/ngày; ba thẻ Trà đá 5 Xu, Trà chanh 10 Xu (cộng ngay 3), Trà đá + hướng dương 15 Xu (cộng ngay 6), mỗi thẻ một nút Gọi. Bảng 540×327 px trên máy tính; 375×519 px trượt từ đáy trên điện thoại, nút Gọi xuống dòng riêng dưới chữ. |
| [Máy tính](desktop-3-menu-thieu-xu.jpg) · [Điện thoại](mobile-3-menu-thieu-xu.jpg) | Ví còn 7 Xu: hai món đắt mờ kèm "Cần thêm 3 Xu" và "Cần thêm 8 Xu", Trà đá vẫn gọi được. |

## Sau khi gọi món

| Ảnh | Nội dung |
| --- | --- |
| [Máy tính](desktop-4-toast-chao.jpg) · [Điện thoại](mobile-4-toast-chao.jpg) | Gọi Trà chanh: thông báo đầu là lời Bà Tư (một câu ngẫu nhiên trong 4 câu), hai bảng đã đóng. |
| [Máy tính](desktop-5-toast-thuong.jpg) · [Điện thoại](mobile-5-toast-thuong.jpg) | 2,2 giây sau: "Trà chanh +3 Thể lực · Ngồi cùng Lan: +3 Thể lực · đã nghỉ 10/60 phút hôm nay". Trên điện thoại thông báo HUD chỉ rộng 188 px (giới hạn sẵn có của `.gt`) nên xuống 6 dòng. |
| [Máy tính](desktop-6-toast-tra-da.jpg) · [Điện thoại](mobile-6-toast-tra-da.jpg) | Gọi Trà đá, không có bạn: thông báo phần thưởng chỉ còn "Trà đá · đã nghỉ 10/60 phút hôm nay". |
| [Máy tính](desktop-7-cong-vien.jpg) · [Điện thoại](mobile-7-cong-vien.jpg) | Ghế đá Công Viên giữ nút cũ `Ngồi ghế đá (Miễn phí · 10 phút ×2)` và gửi không kèm món. |

Body hai lần gọi ghi được: `{"poiCode":"tra_da_ba_tu","item":"tra_chanh"}` và `{"poiCode":"tra_da_ba_tu","item":"tra_da"}`, kèm header `Idempotency-Key`.

## Chưa kiểm tra

- Chưa mở `/play` thật với API, realtime và database: chưa thử đứng ở quán cùng một người bạn đang nghỉ để nhận +3 Thể lực; chưa xem thông báo trên HUD thật (trang lab không có HUD).
- Chưa thử trên điện thoại thật. Thông báo HUD trên điện thoại rộng nhất 188 px với mọi thông báo (hiện tượng sẵn có của `.gt`: `left: 50%` nên độ rộng co theo nửa màn hình), chưa sửa trong task này.
