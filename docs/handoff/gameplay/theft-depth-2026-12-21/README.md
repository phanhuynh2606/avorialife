# UPG-06 · Trộm có chiều sâu — Tha thứ/Trả đũa, bậc Tai tiếng, thẻ Giúp nhanh

[Task Notion](https://app.notion.com/p/42cc49753825812b90e7ddd3b3d2070d) · [Báo cáo ngày 21/12](../../../reports/2026-12-21.md#upg-06--trộm-có-chiều-sâu-tha-thứtrả-đũa-bậc-tai-tiếng-thẻ-giúp-nhanh)

Ảnh chụp ngày 21/12/2026 bằng Chrome 159 headless qua CDP (cổng debug 9341, `--user-data-dir` riêng, đóng bằng `Browser.close`) trên trang lab tạm `/lab/upg06` — trang này chỉ dựng `FriendsPanel` với API giả bằng `window.fetch`, đã xoá trước khi commit. Dev server `next dev -p 3313`, tắt theo PID sau khi chụp. Console không lỗi, không có cảnh báo; không tràn ngang ở cả hai cỡ màn hình.

## Máy tính 1366×768

| Tab Vườn: Giúp nhanh + nhật ký có 2 nút | Hỏi lại trước khi Trả đũa | Tab Bạn bè: bậc Tai tiếng trên thẻ bạn |
| --- | --- | --- |
| ![Nhật ký vườn có nút Tha thứ và Trả đũa](farm-1366.png) | ![Hộp thoại xác nhận Trả đũa](confirm-1366.png) | ![Thẻ bạn với ba bậc Tai tiếng](friends-1366.png) |

## Điện thoại 375×667 (DPR 2, cảm ứng)

| Tab Vườn | Nhật ký vườn (cuộn tới) | Hỏi lại trước khi Tha thứ | Thẻ bạn |
| --- | --- | --- | --- |
| ![Tab Vườn trên điện thoại](farm-375.png) | ![Nút Tha thứ và Trả đũa trên điện thoại](farm-375-log.png) | ![Hộp thoại Tha thứ trên điện thoại](confirm-375.png) | ![Bậc Tai tiếng trên thẻ bạn, điện thoại](friends-375.png) |

## Điều ảnh cho thấy

- Dòng "X vặt trộm vườn bạn" còn hạn có 2 nút **Tha thứ (+10 EXP)** và **Trả đũa**; dòng đã chọn hiện "Đã tha thứ" / "Đã trả đũa" cạnh giờ; dòng quá hạn (Nam vặt trộm cách đây 5 ngày) không có nút. Dòng bị chó bắt khi nạn nhân đang trả đũa ghi "nộp phạt 210 Xu (trả đũa ×2)".
- Cả hai lựa chọn đều hỏi lại bằng `AlertDialog` (không dùng `window.confirm`), nút Trả đũa màu đỏ.
- Mục **Giúp nhanh** đặt trên nhật ký: mỗi bạn một thẻ ghi việc còn thiếu ("Còn 1 ô cần tưới, 1 ô có sâu") và nút Giúp nhanh. Trên 375 px nút xuống dòng riêng, không bị bóp.
- Bậc Tai tiếng trên thẻ bạn: Hiền lành (xanh), Tinh nghịch (vàng), Khét tiếng (đỏ), cùng hàng với mệnh giá cấp; tre chuột hiện "Tai tiếng: N điểm".
