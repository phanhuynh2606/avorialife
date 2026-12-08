# Thi bằng lái tại Trung tâm sát hạch Hoa Sữa

Bản thảo để đồng bộ vào mục thi bằng lái của Notion 27.

## Đăng ký và dự thi

Qua cổng Trung tâm sát hạch và sân lát gạch để vào nhà điều hành, rồi đăng ký tại quầy check-in. Chọn xe máy hoặc xe điện để thi A1, hoặc ô tô để thi B. Lệ phí mặc định là 100 Xu cho A1 và 200 Xu cho B. Người chơi làm 5 câu lý thuyết tại bàn thi đúng hạng, cần đúng ít nhất 4 câu và trả lời đúng câu điểm liệt. Khi qua lý thuyết, đi qua Lối ra sân phía sau phòng thi, theo hành lang có mái và ghế chờ đến cửa chuyển sang sân riêng của hạng đã đăng ký.

Trong sân thực hành, tới vòng Nhận xe. Lái tới vạch Xuất phát rồi xác nhận đội mũ bảo hiểm với A1 hoặc thắt dây an toàn với B. Thời gian bắt đầu khi máy chủ xác nhận xe đã tới đúng vạch. Theo cọc đang sáng, đi đúng thứ tự và giữ xe trong làn sơn. Máy chủ chấm từ đường xe realtime, thời hạn và snapshot của lượt thi. Qua đích A1, theo vạch dẫn sang ô Trả xe. Qua đích B, theo nhánh rẽ trái về vành đai trước vạch xuất phát, rồi rẽ vào ô Trả xe nằm bên trái khu nhận xe. Sau đó xuống xe và đi theo lối lát dành cho người đi bộ về cổng sân. Từ cổng sân có thể về sảnh rồi ra phố.

## Các bài sa hình

- **A1** gồm vòng số 8, đường thẳng hẹp, đường có vạch cản xen kẽ và đường gồ ghề. Hai vòng xếp dọc, xuất phát ở chân vòng dưới. Ba làn ngang cùng chiều dài nối nhau bằng cung quay đầu. Đi giữa hai vạch đường hẹp, lượn qua các vạch cản rồi qua dãy gờ đến vạch kết thúc. Thời gian mặc định 120 giây.
- **B** gồm xuất phát, dừng nhường người đi bộ, dừng và khởi hành ngang dốc, vệt bánh xe và đường vuông góc, ngã tư đèn tín hiệu, chữ S, ghép xe dọc, đường sắt, thay đổi số, ghép xe ngang và kết thúc. Xuất phát, vạch người đi bộ và dốc cầu ở cạnh dưới. Ngã tư đèn ở giữa vành đai, chữ Z ở dưới phải, chữ S và đường sắt ở trên phải. Ghép dọc và đường bằng ở trên trái, ghép ngang và đích ở nửa trái. Thời gian mặc định 180 giây để đủ chạy tuyến 11 bài. Ngoài cọc, làn, xe, phiên di chuyển và thời gian, máy chủ chấm thêm luật từng bài B (trượt ngay khi phạm):
  - Bài 2 người đi bộ, bài 3 dốc, bài 8 đường sắt: dừng hẳn ít nhất 1 giây, đầu xe trong khoảng 5 m trước vạch dừng và không chạm vạch. Bài 3 dừng trên dốc trước vạch vàng.
  - Bài 5 ngã tư: đầu xe vượt vạch dừng khi đèn đỏ là trượt. Chu kỳ đèn 6 giây đỏ, 8 giây xanh, 2 giây vàng, tính theo giờ máy chủ; vàng vẫn được đi.
  - Bài 7 ghép dọc và bài 10 ghép ngang: dừng hẳn ít nhất 1 giây với tâm xe cách tâm ô không quá 1,2 m rồi mới rời ô.
  - Bài 9 tăng tốc: đạt ít nhất 20 km/h trên đoạn giữa biển Tăng số và Về số.
  - HUD hiện gợi ý luật của bài đang chạy; biên bản trượt ghi rõ lỗi (không dừng trước vạch, vượt đèn đỏ, chưa đạt 20 km/h, chưa dừng trong ô).

## Ghi chú vận hành

- Dốc B dài 15 m, lên và xuống 10%, có đỉnh bằng. Vạch dừng trước chân dốc cách 6 m. Cụm biển trên đoạn đường bằng dùng khoảng cách 8 m trong game, tương đương 32% của khoảng cách 25 m trong ảnh tham chiếu.
- Sim dùng tốc độ và bán kính quay xe từ game-config. A1 chạy 64,6/120 giây, còn 46,2% thời gian. B chạy đúng luật (dừng vạch, chờ đèn xanh, đỗ ô) hết 100/180 giây, còn 44% thời gian. Xe B giảm tốc khi vào cua và tăng tốc trên đoạn thẳng.
- Thời gian B chỉnh trong mục Shipper → Thi bằng lái. Trượt mặc định chờ 60 giây. Lượt đã mở giữ nguyên câu hỏi, tuyến đường và thời hạn theo snapshot. Snapshot dùng tọa độ sân trước đây được phục vụ trong sân tương thích, gồm cả mặt bằng B cũ.
- Sau khi đậu, bằng xuất hiện trong hồ sơ. Đến Văn phòng Phường để nâng hạng Shipper nếu đủ điều kiện. Việc sở hữu và sử dụng xe cá nhân vẫn theo luật hiện hành.
