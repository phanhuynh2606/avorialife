# QA production ngày 20/12/2026

Kiểm tra trên [Xóm Vườn](https://xomvuon.online) bằng Chrome WebGPU 1360 × 820, Playwright và DevTools. Lúc 17h20 giờ Việt Nam, trước khi truy cập tài nguyên tĩnh mới, [bản tin 2026.12.20](00-deploy.jpg) đã có đủ nội dung dự kiến cho `4cd0dccd`. Giao diện không cho đối chiếu trực tiếp SHA máy chủ.

Dùng tài khoản QA cấp 1 và 15. Điều phối viên chuẩn bị Xu, cá hiếm, túi đầy, thân thiết và tiến độ nhiệm vụ trên tài khoản thử. Các lượt câu, bán, chơi và làm ca chạy qua giao diện thật.

| Mục | Kết quả | Thao tác và bằng chứng |
| --- | --- | --- |
| Câu cá cấp thấp | ĐẠT | Cấp 1 mở M thấy [khóa cấp 4](01-ca-lv1.jpg). |
| Mồi và rời chòi | ĐẠT | Tới [Ông Năm](22-fish-start.jpg), [mua 10 mồi với 20 Xu](23-bait.jpg). Rời khi chờ cá có [hỏi ở lại hay rời](24-confirm.jpg). |
| Câu bình thường | ĐẠT | [Quăng](25-normal-cast.jpg), giật bằng Space, [kéo và nhả](25-normal-reel.jpg), nhận [Cá Lóc 0,62 kg và 44 XP](25-normal-result.jpg). |
| Độ trễ 600 ms | ĐẠT | Đặt latency 600 ms qua CDP. [Quăng](26-rtt600-cast.jpg), giật, [kéo](26-rtt600-reel.jpg) trả 201 sau 712, 714, 722 ms. Nhận [Cá Lóc 1,82 kg và 44 XP](26-rtt600-result.jpg). |
| Túi đầy | ĐẠT | [7 mồi](27-before.jpg), [94 năng lượng](30-energy.jpg). Lấp [30/30 ô](33-bag.jpg) rồi quăng. [HTTP 400 yêu cầu trống một ô, vẫn 7 mồi](31-full.jpg), [năng lượng giữ nguyên](32-energy.jpg). |
| Cá hiếm | ĐẠT | [Ông Năm](36-sell.jpg) mua Cá Chạch Vàng [18.914 → 19.214 Xu](37-sold.jpg). [Anh Tín](43-tin.jpg) mua Cá Koi Gấm [20.200 → 20.700 Xu](44-tin-sold.jpg). Tại Chợ Trời vào Quầy của tôi, treo 1 Cá Koi Gấm giá 500 Xu, [bị từ chối vì loại vật phẩm](38-market.jpg). |
| SN1 | ĐẠT | Thân thiết 5, mang 5 hướng dương. [Dấu !](13-salon-mark.jpg), vào Tiệm Gội Đầu, [nhận từ Chị Ngân](16-sn1-accept.jpg), [đủ đồ](17-sn1-ready.jpg), ra xem [dấu ?](18-salon-turnin.jpg), [trả](19-sn1.jpg). HTTP 201, [19.486 → 19.526 Xu](20-sn1-paid.jpg), [thân thiết 6](21-sn1-done.jpg). |
| S01 và nhãn | ĐẠT | Túi không có bánh, [nhận S01](03-s01.jpg) chỉ thấy yêu cầu mang 1 Bánh Mì Nướng, không có Nhận thưởng. [Ông Năm](29-objective.jpg) ghi “Câu Cá Rô Đồng 0/3”. |
| Ông Năm sau 21h | KHÔNG KIỂM ĐƯỢC | [Gặp ban ngày](28-ongnam.jpg), ngoài khung giờ yêu cầu. |
| Cung cấp 1 | ĐẠT | [Vào sảnh](05-cung-lv1.jpg), [Đuổi Chuột khóa cấp 10](06-mole-lv1.jpg). Chọn [Caro, Vào nhanh với bot](07-ban-lv1.jpg), bắt đầu, [nhấn E vẫn ở bàn](08-caro-e.jpg), [bot đi đáp](09-caro-move.jpg). Chưa thử chủ bàn rời với hai người thật. |
| Quầy Đổi Quà | ĐẠT | [Mở được quầy](14-ticket.jpg). Đứng cạnh quầy, mở sảnh và nhấn E, [sảnh vẫn mở](15-e-counter.jpg). |
| Dọn rác | ĐẠT | Chuẩn bị S01 và S02 đã nhận thưởng, [S03 còn thiếu ca](45-s03-before.jpg). [Nhận ca](46-cleanup.jpg), [5/6](48-cleanup.jpg) rồi [6/6](49-finish.jpg), thêm 40 Xu, 10 Phiếu, 1 Phố Sạch. [Huy hiệu](50-badge.jpg) và [S03 đủ hai mục 1/1, có nút Nhận](51-s03-after.jpg) ngay, không tải lại. |
| Crab | ĐẠT | Trong ca dọn rác mở Điện thoại → Crab → Gọi xe. [Thông báo yêu cầu kết thúc ca trước khi gọi xe về nhà](47-crab.jpg). |
| Phát báo | ĐẠT | [HUD ghi Tiệm Hạt Giống Chú Sáu](52-paper.jpg). Minimap và [bản đồ M](53-paper-map.jpg) cùng có điểm vàng “Điểm giao báo kế tiếp” khớp điểm đầu job:state. [Cột sáng bên phải biển Kim Hoàn An Thuận](61-paper-beam.jpg) xuyên nhà, [biến mất khi bỏ ca](62-paper-off.jpg). |
| Chơi lại Đuổi Chuột | ĐẠT | Cấp 15 [bắt đầu](64-mole.jpg), đợi [hết 60 giây, 0 điểm](65-mole-done.jpg), bấm ngay [Chơi lại](66-replay.jpg). start, finish, start đều HTTP 201, không có 409. |
| Dịch vụ Chòi Câu Bờ Đông | KHÔNG KIỂM ĐƯỢC | [Đến sát lan can bờ đông](63-east.jpg), chưa vào được chòi để mở bảng. Cần đi từ lối lên cầu gỗ phía tây. |
| HanoiSkyline | KHÔNG KIỂM ĐƯỢC | Nick thử chưa có xe buồng lái. Cần lái ở góc tây bắc Hồ Gươm, nhấn V, kiểm tra tường xám và nhà xa che phố. |
| Console | KHÔNG KIỂM ĐƯỢC | Chưa xác định được tính mới của các cảnh báo ghi bên dưới. |

## Lỗi cần tái hiện

1. **LỖI — Tự vào lại Chợ Trời Hoa Sữa.** Vào chợ, thử treo Cá Koi Gấm, đóng bảng bằng Esc. [Đứng trong chợ](40-market-start.jpg), đi S về cửa rồi thả phím. Hiện [Đang vào phố…](41-market-exit.jpg) rồi [quay vào chợ](42-market-return.jpg) trong khoảng 4 giây. Lặp lại ít nhất hai lần. CDP ghi nhận gửi `interior:leave` rồi `interior:enter` dù không nhấn E. Có thể thoát bằng Về vườn. HUD trong nhà còn ghi “Vườn nhà”.
2. **LỖI — Thông tin người chơi tại Ông Năm.** Dùng nick cấp 15, mở bán cá và chọn Cá Chạch Vàng. So thẻ bên trái với HUD [trước](36-sell.jpg) và [sau bán](37-sold.jpg). Thẻ hiện cấp 1 và thiếu số Xu dù HUD có số dư. Giao dịch vẫn cộng đúng 300 Xu.

## Console

Không thấy ngoại lệ JS chưa bắt hoặc lỗi xác thực WebGPU làm dừng game trong thời gian theo dõi. Có cảnh báo THREE.Clock, PCFSoftShadowMap chuyển sang PCFShadowMap, powerPreference trên Windows, Draw với 0 chỉ số và thiếu thuộc tính uv hoặc position khi chuyển cảnh chợ. Có 404 chưa truy được nguồn, ERR_CONNECTION_CLOSED, 401 lúc refresh và 400 từ npc/talk. Không có bản đối chiếu trước deploy để xác định cảnh báo mới. Theo dõi bị gián đoạn khi đổi phiên trình duyệt.

## Kiểm lại sau 1912bfe3

Ngày 20/12 trên [production](https://xomvuon.online), [bản tin](re-00.jpg) đã có hai dòng sửa thoát cửa và bảng bán cá. Chrome WebGPU 1366 × 768, Playwright điều khiển bàn phím và chuột. Dùng tài khoản QA cũ cấp 50 vì phiên cấp 15 đã đóng. Không chỉnh cấp hoặc ví.

### Thoát cửa — ĐẠT

Vào Chợ Trời Hoa Sữa, mở Chợ trời → Quầy của tôi, Esc, giữ S khoảng 1,15 giây rồi thả. Chờ tối thiểu 5 giây và quan sát chuyển cảnh. Tại hai địa điểm còn lại, thoát bảng nếu có rồi đi S tương tự. HUD trong nhà đều ghi đúng địa điểm. Các ảnh chuyển cảnh được chụp khi màn chờ còn hiện.

| Lượt | Trong nhà | Chuyển cảnh | HUD sau khi rời | CDP sau khi rời và trước khi chủ động di chuyển tiếp |
|---|---|---|---|---|
| Chợ 1 | [Quầy](re-market1-in.jpg) | [Ra phố](re-market1-out.jpg) | Phố Hàng Đào | 0 enter |
| Chợ 2 | [Quầy](re-market2-in.jpg) | [Ra phố](re-market2-out.jpg) | Phố Hàng Đào | 0 enter |
| Chợ 3 | [Quầy](re-market3-in.jpg) | [Ra phố](re-market3-out.jpg) | Phố Hàng Đào | 0 enter |
| Tiệm Gội Đầu Chị Ngân | [Trong tiệm](re-salon-in.jpg) | [Ra phố](re-salon-out.jpg) | Ngoài phố | 0 enter |
| Cung Giải Trí | [Sảnh](re-cung-in.jpg) | [Ra phố](re-cung-out.jpg) | Phố Lý Thái Tổ | 0 enter |
| Chợ 4 | [Quầy](re-market4-in.jpg) | [Ra phố](re-market4-out.jpg) | [Phố Hàng Đào sau tải](re-street.jpg) | 0 enter |

CDP Network.webSocketFrameSent ghi 6 cặp `interior:enter` → `interior:leave`. Lần vào chợ thứ hai là chủ động đi lại qua cửa, lần thứ ba nhấn E. Không có enter tự phát khi thả phím và đứng chờ. Ở lượt chợ thứ tư, vẫn ở ngoài phố sau 12,35 giây kể từ leave, gồm 5,5 giây đứng yên sau khi hết màn chờ.

### Ông Năm — ĐẠT với cấp 50

[Bảng lúc còn túi trống](re-fish0.jpg) khớp HUD cấp 50 và 30.386 Xu. Mua 10 mồi hết 20 Xu, [câu Cá Rô Đồng 0,1 kg](re-fish1.jpg). [Chọn bán một con](re-fish2.jpg) khi có 30.366 Xu. Sau một lần bấm Bán, [thẻ và HUD đều hiện 30.391 Xu](re-fish3.jpg), tăng 25 Xu trong khoảng một giây, vẫn mở bảng. Chưa đo lại với đúng cấp 15.

### GPS Phát báo — ĐẠT trong ba lần giao liên tiếp

Nhận ca tại Nhà Văn Hóa Phường. Không chọn đích thủ công. Đi bộ qua cột sáng. Từng lần, tên đích GPS dưới minimap tự đổi, khớp với HUD và điểm chưa giao đầu tiên của `job:state`.

| Tiến độ | Đích GPS tự chọn |
|---|---|
| [Nhận ca 0/8](re-gps0.jpg) | Tiệm Hạt Giống Chú Sáu |
| [1/8](re-gps1.jpg) | Trạm Thu Mua |
| [2/8](re-gps2.jpg) | Tiệm Tiện Lợi Cô Mai |
| [3/8](re-gps3.jpg) | Quán Trà Đá Bà Tư |

Đã chọn Bỏ ca sau 3/8. Chưa kiểm tra năm điểm còn lại hoặc hành vi GPS khi hoàn thành ca.
