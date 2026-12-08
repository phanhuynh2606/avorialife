# Bãi sát hạch Hoa Sữa — bản đề xuất Function

[Xem phác thảo mặt bằng 90 × 110 m](plans/sodo-y-tuong.png). Sơ đồ dùng để duyệt luồng di chuyển. Các đoạn rẽ, khoảng cách cọc và hành lang sẽ được đo lại theo thông số xe trong game trước khi chốt tọa độ.

## Luồng di chuyển

- Cổng ở phía nam, với đường vào rộng và nhìn được sân. Nhà điều hành hai tầng và ghế chờ phía tây nam giúp người chơi nhận ra nơi làm thủ tục. Xe chờ đỗ ở phía đông nam, tách lối vào khỏi làn thi. Chòi giám sát, cabin chấm điểm, cây, cột loa, đèn và hàng rào đặt ngoài hành lang thi.
- Khu A1 ở tây bắc. Hai đảo tròn nằm trong vòng số 8, bên trái cụm ba làn song song dùng lần lượt cho đường thẳng hẹp, tránh vạch cản xen kẽ và đường gồ ghề. Biển từng bài đặt ở phía tiếp cận để người lái đọc được trước khi tới vạch.
- Khu B ở phía đông. Thứ tự gồm xuất phát, nhường người đi bộ, ngang dốc, ngã tư đèn tín hiệu, đường chữ S, ghép xe dọc, đường sắt, đoạn tăng tốc và kết thúc. Dốc được diễn bằng vạch và biển nếu chuyển động trong bãi chỉ hỗ trợ mặt phẳng. Barie dựng bên lề, để xe đi qua được.
- Giữ giới hạn 120 giây theo quyết định tại S2-13. Mục tiêu của mô phỏng là hoàn tất trong tối đa 84 giây với tay lái và tốc độ từ game-config. Server vẫn lấy mẫu realtime và chấm theo khóa cọc cùng làn đường trong snapshot của lượt. Vùng lượt cũ được giữ thông thoáng, đồng thời vạch chỉ dẫn của lượt cũ vẫn phải khớp snapshot.

## Tham chiếu và vật liệu

- Trung tâm Sài Đồng là tham chiếu cho bố trí biển, camera, nhà điều hành và khu vực chờ. Hai ảnh khảo sát của người dùng là tham chiếu trực tiếp cho hình đảo cỏ, bó vỉa và đường chạy. [Ảnh và ghi nhận của TTXVN](https://baotintuc.vn/nang-cao-chat-luong-sat-hach-cap-giay-phep-lai-xe-post1096352.html) · [Đối chiếu A1](../doi-chieu-a1.jpg) · [Đối chiếu B](../doi-chieu-b.jpg)
- Bốn bài A1 theo thứ tự trong tài liệu sát hạch. B dùng tập bài rút gọn được giao cho Avoria Life. [Thông tư 12/2025/TT-BCA](https://xaydungchinhsach.chinhphu.vn/toan-van-thong-tu-12-2025-tt-bca-cua-bo-cong-an-quy-dinh-ve-sat-hach-cap-giay-phep-lai-xe-119250303174347028.htm)
- Dùng sơn trắng cho mép làn và vạch dừng, vàng cho đường dẫn vòng số 8. Tạo độ tương phản bằng mặt nhựa tối và lề cỏ, kiểm tra biển và vạch từ camera người lái.
- Hai mẫu Polyfork cần kiểm tra ở tỷ lệ nguyên gốc trước khi chọn. [Cọc tiêu 0,35 × 0,50 m](https://polyfork.dev/asset/traffic-cone-c421e4), [ghế chờ](https://polyfork.dev/asset/park-bench-3059dc)
- Ngân sách dự kiến bằng 0 credit Meshy và tối đa 1,5 MB asset mới. Dựng prop đặc thù bằng Blender, dùng lại GLB xe hiện có và gộp vạch, cọc, cây, hàng rào theo vật liệu để giảm draw call.

## Trạng thái duyệt

Coordinator đã duyệt hướng bố trí và quy trình Blender/Polyfork với 0 credit Meshy. [Hình chiếu từ mesh runtime](plans/sodo-runtime.png), [bảng duyệt prop trong Blender](images/prop-contact-sheet.png), [hồ sơ khẩu độ cổng](masks/opening-contact-sheet.png) và [số đo runtime](../metrics.json) lưu cùng bản duyệt. Hồ sơ dùng mục riêng cho mái cục bộ vì sân mở ngoài trời.
