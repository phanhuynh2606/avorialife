# MOB-01 — HUD mobile để duyệt

**Đề xuất** dùng joystick nổi ở vùng ngón cái trái để đi và chạy. Tay phải vuốt cảnh để xoay camera. Dưới phải có một nút đổi theo tình huống và nút Điện thoại. Khi lên xe, hai cụm thao tác đổi sang lái, ga và phanh. Tốc độ và chặng Crab nằm trên cùng.

## Trước và sau

| Trạng thái | Cỡ màn hình | Hiện trạng | Mockup |
| --- | --- | --- | --- |
| Đi bộ ngoài phố | 375 × 812 | [PNG](current/dien-bo-doc.png) | [PNG](mockup/dien-bo-doc.png) |
| Đi bộ ngoài phố | 812 × 375 | [PNG](current/dien-bo-ngang.png) | [PNG](mockup/dien-bo-ngang.png) |
| Lái xe ngoài phố | 375 × 812 | [PNG](current/lai-xe-doc.png) | [PNG](mockup/lai-xe-doc.png) |
| Lái xe ngoài phố | 812 × 375 | [PNG](current/lai-xe-ngang.png) | [PNG](mockup/lai-xe-ngang.png) |
| Trong vườn | 375 × 812 | [PNG](current/vuon-doc.png) | [PNG](mockup/vuon-doc.png) |
| Trong vườn | 812 × 375 | [PNG](current/vuon-ngang.png) | [PNG](mockup/vuon-ngang.png) |

Mở mockup HTML ở trạng thái [đi bộ](mockup/index.html#dien-bo), [lái xe](mockup/index.html#lai-xe) hoặc [trong vườn](mockup/index.html#vuon). Nút Điện thoại mở mẫu ngăn gỗ cho nhiệm vụ, bản đồ, chat, túi và số Xu. Joystick trong PNG đang được kéo để minh họa vị trí và hướng. Khi chơi, joystick chỉ hiện lúc chạm kéo. Tên điểm đến, tiến độ và số liệu trong mockup là ví dụ.

## Hiện trạng

- **Đi bộ ở phố, màn dọc.** Các cụm tài nguyên, XP, thời tiết và minimap chiếm phần trên. Chat, cụm lái, bảng xe và lưới app ăn vào vùng nhìn nhân vật ở nửa dưới. Nút Cài đặt, nút chat và các nút rẽ có cạnh 44 CSS px.
- **Đi bộ ở phố, màn ngang.** Bản đồ và nút Về vườn nằm giữa vùng nhìn. Bảng xe đè lên phần dưới khung chat. Ga và Phanh chồng lên lưới app bên phải. Hai nút trên thanh minimap chỉ khoảng 22 × 22 CSS px.
- **Lái xe ở phố.** Màn dọc xếp cùng lúc thẻ giao hàng, bảng xe, đường tới điểm giao và chat. Màn ngang đặt bản đồ và chỉ đường chính giữa. Bảng xe ở mép dưới che gần hết người lái, đè lên chat và nằm dưới nút Đang nhận đơn. Hai nút rẽ chồng lên cụm cấp/XP.
- **Trong vườn.** Dải app dọc chiếm cạnh phải và chat chiếm góc trái dù chat khu vực chỉ mở ở phố. Xoay ngang, lưới app tràn xuống mép dưới. Hai nút Làm nhanh và Trang trí nằm cao hơn khung chat, che phần cảnh ao và lối đi trái.
- **Điều khiển đi bộ.** Chạm đất hợp lệ đã phát lệnh đi tới. Ngoài phố người đi bộ cũng nhận Ga, Phanh, Trái và Phải từ cụm lái. Người chơi phải dùng nhãn lái xe để đi bộ, và chưa có thao tác cảm ứng riêng để chạy liên tục như phím Shift. Trong vườn có tương tác chạm và đi tới nhưng thiếu cụm điều khiển hướng liên tục.

Đối chiếu hành vi với [HUD hiện tại](../../../../apps/web/src/components/Hud.tsx) và [đầu vào di chuyển](../../../../packages/game-client/src/player.tsx).

## Bố cục đề xuất

| Cảnh | Trên trái | Trên phải | Dưới trái | Dưới phải |
| --- | --- | --- | --- | --- |
| Đi bộ | Cấp và Thể lực | Tên khu vực | Joystick nổi | Hành động gần nhất, Điện thoại |
| Lái xe | Chặng Crab khi có đơn | Tốc độ | Rẽ trái và phải | Ga, Phanh, Xuống xe |
| Vườn | Cấp và Thể lực | Tên vườn | Joystick nổi | Hành động gần nhất, Điện thoại |

- HUD dùng kính slate. Điện thoại dùng khung gỗ, hành động thu hoạch dùng giấy kem. Nút ngữ cảnh rộng 76 CSS px. Kích thước tối thiểu của nút là 48 × 48 CSS px.
- HTML dùng viewport-fit=cover và CSS lấy safe-area từ trình duyệt. Mockup dự phòng 48 px ở trên và 36 px ở dưới khi dọc, 48 px ở hai cạnh và 24 px ở dưới khi ngang.
- Chặng Crab dành cho lúc có đơn. Khi cần xem bản đồ lúc đang chạy đơn, người chơi dừng xe rồi mở lại Điện thoại sau khi xuống xe. Giữ biển chỉ dẫn trong cảnh khi đang cần dẫn đường.

### Kết quả đo mockup

| Cảnh | Dải giữa trống, dọc | Dải giữa trống, ngang |
| --- | ---: | ---: |
| Đi bộ | 71,8% | 60,3% |
| Lái xe | 68,5% | 60,1% |
| Vườn | 71,8% | 60,3% |

Dải giữa là hình chữ nhật chạy hết chiều rộng, từ đáy cụm trên thấp nhất đến đỉnh cụm dưới cao nhất. Khi tính phần màn hình ngoài bốn hộp bao HUD, cảnh vẫn có 89–92% diện tích trống. Đo hộp nút ở cả sáu bố cục và khi mở Điện thoại cho kết quả ≥ 48 × 48 CSS px. Bốn cụm trong mỗi bố cục nằm gọn trong màn hình và không giao nhau.

## Di chuyển và camera

| Phương án | Ưu điểm | Nhược điểm |
| --- | --- | --- |
| Joystick cố định dưới trái | Dễ thấy ngay lần đầu, vị trí nhất quán giữa các cảnh | Chiếm chỗ cả lúc đứng yên, khó với tới với một số cách cầm máy |
| Joystick nổi ở vùng dưới trái | Nằm ngay dưới ngón cái, cảnh thoáng khi buông tay, đổi hướng liên tục khi đi hoặc chạy | Cần gợi ý lần đầu và vùng bắt đầu rõ để tránh kích hoạt nhầm |
| Chạm đất để đi tới | Một ngón thao tác được với quãng ngắn | Khó chạy và chỉnh hướng liên tục, dễ xung đột với chạm ô đất hoặc tương tác, cần đường đi hợp lệ |

**Khuyến nghị** joystick nổi là thao tác chính ở phố, vườn và trong nhà. Chạm kéo ở vùng ngón cái trái. Kéo nhẹ để đi, kéo xa để chạy, hướng tương đối theo camera. Buông tay để dừng. Vuốt trên phần cảnh bên phải để xoay camera, chụm hai ngón để zoom. Nút HUD nhận thao tác trước vùng kéo và vùng camera. Dùng ngón trái để di chuyển đồng thời với ngón phải để xoay.

Có thể giữ chạm vào mặt đất hợp lệ để đi tới theo hướng MOB-02, với thao tác đi tới chỉ kích hoạt khi ngón tay đứng yên. Chạm ngắn vào ô đất, NPC hoặc đồ vật giữ tương tác tại chỗ. Cần thử riêng việc hủy lệnh đi tới khi xoay camera, chạm vật thể hoặc bắt đầu kéo joystick.

## Điểm cần duyệt

1. Duyệt joystick nổi và vùng vuốt camera. Xác nhận giữ chạm để đi tới trong MOB-02 hay sau khi trải nghiệm joystick.
2. Duyệt gom nhiệm vụ, minimap, chat và Xu vào Điện thoại mặc định. Bố cục đề xuất trong Epic và MOB-04 còn đặt một dòng nhiệm vụ, Xu và minimap trên HUD. MOB-04 cũng dự kiến giữ minimap khi lái. Nếu cần một widget luôn nhìn thấy, chọn widget trước khi triển khai.
3. Duyệt chế độ lái tối giản và hai nút rẽ kèm Ga, Phanh. Xác nhận người đang lái có cần mở lại bản đồ khi dừng xe mà vẫn ngồi trên xe.

## Phân việc sau duyệt

| Task | Phạm vi đề xuất |
| --- | --- |
| [MOB-02](https://app.notion.com/p/431c49753825812db5b6e51e9bdc798e) | Joystick nổi, camera, giữ chạm đi tới theo lựa chọn đã duyệt, chuyển qua lại với cụm lái. Tái dùng intent hiện có và xử lý nhả, hủy chạm, mất focus hoặc xoay máy. |
| [MOB-03](https://app.notion.com/p/431c4975382581f0ad63eac8139c1434) | Một nút ngữ cảnh đổi nhãn và hình theo hành động hợp lệ gần nhất. Thử lên xe, nói chuyện, thu hoạch và vào nhà. |
| [MOB-04](https://app.notion.com/p/431c4975382581c68469ebdf93757206) | Bốn góc, safe-area, hai hướng màn hình và chế độ lái tối giản. Dùng chung tiêu chí kiểm thử với task HUD thu gọn khi lái và cụm lái mobile. Giữ bố cục mặc định ổn định khi task kéo thả widget triển khai riêng. |
| [MOB-05](https://app.notion.com/p/431c497538258161b8d5eca6e678fe0a) | Gom lối vào các app và thông báo trong Điện thoại. Đối chiếu đường vào tất cả tính năng hiện tại và kiểm tra số báo chưa đọc. |
| [MOB-06](https://app.notion.com/p/431c49753825817c916ec3627b6ed900) | Đo FPS, độ trễ chạm, draw calls và bộ nhớ trên máy tầm trung ở phố đông, sau đó thử chất lượng thích ứng. Mục tiêu của Epic là ≥ 30 FPS ổn định, phản hồi chạm dưới 100 ms. |

Điểm phụ thuộc đầu tiên là duyệt MOB-01. Sau đó MOB-02 kiểm chứng thao tác chính. MOB-03 và MOB-04 có thể phát triển song song khi đã chốt vị trí và cách phân vùng đầu vào. MOB-05 nối các điểm vào của MOB-04. MOB-06 đo từ đầu và nghiệm thu lại sau khi tích hợp.

## Điều kiện chụp

- Ảnh hiện trạng chụp từ trang /play của mã tại commit 1fa9ebd1 chạy local. Hồ sơ, vườn, phiên khu phố và đơn Crab đến từ API và Socket.IO mẫu trên loopback. Dùng mức đồ họa Thấp để giữ cùng điều kiện chụp. Ảnh vườn ẩn chỉ báo lỗi của môi trường phát triển Next.js.
- Chrome giả lập cảm ứng, DPR 1, kiểm tra pointer: coarse và kích thước viewport trước khi xuất PNG. Nền mockup lấy từ cùng cảnh 3D rồi làm mờ nhẹ để dễ đọc HUD. Kiểm tra trực quan các ảnh, kích thước PNG và hộp chạm trong trình duyệt. Safe-area thực tế, cảm giác kéo joystick và hiệu năng sẽ cần thử trên thiết bị thật.

Nguồn phạm vi và tiêu chí. [MOB-01](https://app.notion.com/p/431c49753825810aa8b0dc1dbcc16520) · [Epic Mobile UI 2.0](https://app.notion.com/p/431c4975382581e397a0f644df79e961)

## Quyết định của người dùng (09/12/2026)

1. **Di chuyển:** chỉ dùng joystick nổi. Vuốt bên phải để xoay camera. **Không** làm giữ chạm để đi tới.
2. **Widget luôn hiện:** số Xu, dòng nhiệm vụ hiện tại và bản đồ nhỏ (bản đồ giữ cả khi lái). Các mục còn lại thu vào nút Điện thoại.
3. **Khi lái:** nút Điện thoại và bản đồ chỉ hiện lúc xe đứng yên (tốc độ = 0), ẩn khi đang chạy.
4. Sửa khi làm MOB-04: chữ "Thu hoạch" bị cắt ở màn ngang của vườn.
