# Đền Ngọc Sơn: đọc bia, vái lễ, thỉnh chuông và xin lời chúc (UPG-09)

[Task Notion](https://app.notion.com/p/42cc497538258105ad9fc6477aaa26dd) · [Báo cáo ngày 21/12](../../../reports/2026-12-21.md)

Ảnh chụp ngày 21/12/2026 trên Chrome qua CDP (cổng debug 9336, `--user-data-dir` riêng, đóng bằng `Browser.close`), dev server `next dev -p 3311` đã tắt. Trang chụp là trang lab tạm chỉ dựng `CityPoiPrompt` với bridge rỗng ở vị trí tâm đền (đã xoá, không nằm trong commit). API giả bằng `Fetch.fulfillRequest` cho hai endpoint `v1/city/temple/blessing`; tiếng chuông không nghe được trong ảnh. Kích thước khung: máy tính 1366×768, điện thoại dọc 375×667 (DPR 2, cảm ứng). Console không có lỗi; không có tràn ngang hay dọc ở ảnh nào (kích thước tài liệu bằng khung).

## Dải 4 nút ở sân đền

| Ảnh                                                                      | Nội dung                                                                                       |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| [Máy tính](desktop-1-prompt.jpg)                                         | Một hàng 4 nút (dải rộng 494 px): Đọc bia · Đền Ngọc Sơn, Vái lễ, Thỉnh chuông, Xin lời chúc.  |
| [Máy tính, chuông đang hồi](desktop-2-chuong-hoi.jpg)                    | Nút Thỉnh chuông mờ, ghi "Thỉnh chuông · còn 15 giây"; vẫn một hàng (576 px).                  |
| [Máy tính, đã nhận lời chúc](desktop-6-da-nhan.jpg)                      | Nút cuối ghi "Đã nhận lời chúc hôm nay", vẫn một hàng (661 px, trần 680 px).                   |
| [Máy tính, khách](desktop-7-khach.jpg)                                   | Khách chỉ có 3 nút, không có nút xin lời chúc.                                                 |
| [Điện thoại dọc](mobile-1-prompt.jpg)                                    | Lưới 2×2, mỗi nút 172×40–50 px, nhãn dài xuống hai dòng, đáy dải ở 565 px trên màn cao 667 px. |
| [Điện thoại dọc, chuông đang hồi](mobile-2-chuong-hoi.jpg)               | "Thỉnh chuông · còn 15 giây" mờ, xuống hai dòng, không bị cắt.                                 |
| [Điện thoại dọc, đã nhận, tải lại trang](mobile-0-da-nhan-tai-trang.jpg) | Nút ghi "Đã nhận lời chúc hôm nay" ngay sau khi tải.                                           |
| [Điện thoại dọc, khách](mobile-7-khach.jpg)                              | Ba nút: hàng trên hai nút, hàng dưới một nút bên trái.                                         |

## Bảng bia và lời chúc

| Ảnh                                                                          | Nội dung                                                                                        |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [Máy tính, vái lễ](desktop-4-vai-le.jpg) · [Điện thoại](mobile-4-vai-le.jpg) | Chỉ hiện thông báo "Bạn kính cẩn vái lễ"; không có hoạt ảnh (thư viện không có clip cúi chào).  |
| [Máy tính, bảng bia](desktop-3-bia.jpg)                                      | Bảng `Bia Đền Ngọc Sơn` 540×345 px, tấm giấy kem 4 câu, nút Đóng.                               |
| [Điện thoại, bảng bia](mobile-3-bia.jpg)                                     | Bảng trượt từ đáy (451 px), chữ không cắt, không cần cuộn.                                      |
| [Máy tính, lời chúc](desktop-5-loi-chuc.jpg)                                 | Bảng `Lời chúc hôm nay`: câu tục ngữ, "Bạn nhận thêm 10 Thể lực.", nhắc 1 lần/ngày, nút Cảm ơn. |
| [Điện thoại, lời chúc](mobile-5-loi-chuc.jpg)                                | Câu xuống hai dòng trong tấm giấy, bảng 335 px, nút Cảm ơn full rộng.                           |
| [Điện thoại, đã nhận](mobile-6-da-nhan.jpg)                                  | Sau khi đóng bảng: nút "Đã nhận lời chúc hôm nay"; bấm lại chỉ xem lại câu.                     |

## Chưa kiểm tra

- Chưa mở `/play` thật với API, realtime và database: chưa kiểm presence thật khi đứng ở sân đền (server kiểm lại bán kính 12 m), chưa nghe tiếng chuông trong game, chưa thử trên điện thoại thật.
- Chưa có hoạt ảnh cúi chào; nếu PO muốn thì cần thêm clip mới vào `anims.glb`.
