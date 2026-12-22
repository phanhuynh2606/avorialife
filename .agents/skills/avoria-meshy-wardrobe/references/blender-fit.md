# Fit đồ rời trong Blender

## Chuẩn bị và đo

1. So đúng `bpy.data.filepath`, chế độ Object, biến đổi parent, đơn vị, rest pose, bone names và nhóm che da của base. Đọc trạng thái trước khi sửa. Khi file đang mở có thay đổi, dùng `save_as_mainfile(copy=True)` cho bản sao phiên ngoài repo. Kiểm tra lại file đích trước khi lưu để giữ phần người khác vừa sửa. Không chuyển cả scene sang file khác qua MCP khi còn thay đổi chưa lưu.
2. Nếu có GLB nguồn, nhập vào collection làm việc hoặc file tạm. So sánh danh sách object trước/sau để lấy đúng các phần, kể cả túi, nút, dây. Tách vật thừa, kiểm tra normals, mặt trong, đỉnh rời, mặt quá dài, vùng bị dính và lỗ bị bịt. Weld theo khoảng cách đã đo. Hai lớp vải gần nhau hoặc hai mép khóa kéo cần giữ tách biệt.
3. Lấy lưới về cùng hệ tọa độ với rig trước khi đo, chuyển qua matrix world và inverse của rig. Blender dùng Z lên, glTF dùng Y lên. Đối chiếu khoảng cách vai, khuỷu, cổ tay, ngực, hông, đáy quần và bàn chân trên **từng base**. Không dùng lại hệ số dịch, số đỉnh hay chỉ số UV của Bomber cho áo khác.

## Dựng áo thủ công

1. **Đo và dựng phom.** Làm trên bản sao của base. Lấy các tiết diện ở cổ, ngực, eo, cạp quần và cánh tay trong rest pose. Dựng lưới quad theo các vòng đo, chừa độ rộng theo kiểu áo, nối vòng nách vào ống tay. Đặt tâm bo theo trục và tiết diện thật của từng tay. Kiểm silhouette trước, nghiêng, lưng bằng vật liệu trơn.
2. **Tạo chi tiết.** Dùng geometry cho nếp lớn, độ dày gấu, bo, nẹp và lá cổ. Giữ các mép mở, tránh mặt trùng và tách lớp lót khỏi mặt ngoài. Bám nút, đường chỉ và huy hiệu vào mặt vải, nội suy weight từ chính vùng đó để chi tiết đi theo áo.
3. **Làm chất vải.** Đặt hướng UV dọc thớ từng mảnh. Dùng Principled BSDF cho vải, chỉnh roughness, sheen và bump nhỏ theo cỡ sợi. Kiểm vân khi chuyển động và khi thu nhỏ. Tách vùng nhuộm thân, cổ, bo, viền bằng material hoặc mask. Thử hai phối màu, giữ màu riêng cho nút và logo. Ghi rõ điều khiển màu ở đâu trong Blender.
4. **Mặc thử.** Gắn áo vào rig hiện có theo mục chuyển weight dưới đây. Thêm lựa chọn riêng trong bản thử. Kiểm tra driver ẩn áo cũ, mask da tay, morph cổ và việc trả về trạng thái cũ khi đổi áo. Xem cả hai bên khi khép tay, giơ tay, gập khuỷu, đi bộ và cúi người. Phân biệt lỗi lưới, weight và vệt do ánh sáng trước khi sửa.
5. **Duyệt ở Blender.** Lưu `.blend` riêng, mở đúng món ở Material Preview, báo đường dẫn và cách chọn áo. Khi chờ duyệt, dừng tại đây. Sau khi được yêu cầu chuyển, bake chi tiết procedural cần giữ, gom vùng nhuộm vào mask nếu thích hợp, đo lại số primitive và thử trên Lab. Không mặc định node hoặc driver Blender sẽ tự chuyển sang glTF.

## Fit theo slot

| Slot | Cách fit và rig | Cần quan sát lúc cử động |
|---|---|---|
| `top` | Đặt vòng cổ, hai vai, tay áo theo trục cánh tay, bo quanh cổ tay. Chia vùng ngực, eo, gấu và tay để chỉnh độ rộng độc lập. Gấu chồng lên cạp khi cúi. | Khoảng hở ở cổ và eo, gấu chui vào quần, nách kéo nhọn, ngón tay bị ẩn |
| `bottom` | Fit cạp theo hông, tách đáy và hai ống. Gán từng ống theo chân cùng bên. Giữ khoảng trống cho đầu gối và nếp vải khi ngồi. | Cạp tụt, bẹn dính, mặt sau gối bị lật, gấu chồng giày |
| `shoes` | Căn lòng bàn chân, gót, mũi, bề dày đế. Kiểm tra trái/phải và normals khi mirror. Chuyển weight theo Foot và vùng mũi tương ứng với rig. | Đế chạm đất, không trượt gót, quai không cắt chân. Giữ da lộ ra khi dùng dép |
| `hair` | Fit theo hộp sọ, trán, tai, gáy. Tóc ngắn bám Head, tóc dài cần thử thêm va vai. Giữ biến thiên sáng tối để nhuộm. | Khe hở chân tóc, xuyên tai hoặc mắt khi quay đầu, phần nhuộm lem vào da |

## Chuyển weight và gỡ lỗi

- Ưu tiên món đã rig cùng kiểu trên cùng base, ví dụ áo dài tay dùng sweatshirt. Nếu chưa có, lấy vùng cơ thể tương ứng. Dùng Data Transfer với Nearest Face Interpolated hoặc nội suy barycentric trên tam giác nguồn ở rest pose. Giới hạn nguồn theo vùng và bên để tay áo không lấy weight của sườn hoặc cánh tay bên kia.
- Ánh xạ theo tên xương, lọc nhóm phụ. Trộn và làm mượt cục bộ trên các cạnh liền nhau của vải. Giữ tối đa 4 ảnh hưởng deform có trọng số dương, tổng mỗi đỉnh bằng 1, không bỏ đỉnh của nút và túi. Gắn Armature modifier trỏ đúng rig đích. Giữ nguyên rest pose, xương ngón tay và tỉ lệ thân.
- **Nách có mũi nhọn** — xem wireframe cả hai bên ở rest và đúng khung lỗi. Tìm lớp vải gập ngược, cạnh rất ngắn có chênh weight lớn và đỉnh bị kéo sang thân. Sửa nếp rồi mới làm đều weight qua Spine, Shoulder, Arm, ForeArm. Ngưỡng trong `check_sleeves` của exporter chỉ là kiểm tra riêng cho Bomber.
- **Vệt nâu xanh khi giơ tay** — xem riêng base color với ánh sáng trung tính và đối chiếu UV checker. Nếu vệt nằm trong albedo, tách UV tại vòng ráp tay và thân, dùng mẫu vải sạch cùng chất liệu hoặc bake lại vùng bẩn. Chừa padding cho mipmap, kiểm cả hai bên sau nén. Nếu chỉ tối trong ánh sáng, kiểm normals, AO và mặt chồng. Tăng độ phân giải không xử lý bóng đã in lên ảnh.
- **Xuyên da** — ưu tiên chỉnh phom rồi che đúng vùng kín bằng mask. Nếu cần morph cổ, kích hoạt theo món, trả về giá trị gốc khi tháo. Không xóa vĩnh viễn phần thân dùng cho các bộ khác. Giữ bàn tay, cổ chân hoặc ngón chân theo độ hở của đồ.
- **Mất chất vải trên web** — lưu texture nguồn và pack ảnh vào bản làm việc. Base color sRGB, normal và roughness ở Non-Color khi có. Dùng sheen và bump nhẹ trong Blender. Noise, wave, driver và node tự tạo cần bake hoặc ánh xạ thành material runtime nếu muốn giữ hiệu ứng. Kiểm đường chỉ, túi, logo, sọc bo ở cự ly xa và gần.

## Khi cùng thiết kế cần cho hai base

Bắt đầu từ cùng GLB thô để giữ mẫu và màu. Kiểm tên, thứ tự, parent, rest transform, inverse bind và độ ôm trên từng cơ thể. Chỉ dùng chung một GLB khi tất cả khớp và chuyển động của cả hai đạt. Nếu lệch, dùng cùng mã thiết kế nhưng tạo lưới fit và skin riêng cho base còn lại. Tránh thay tỉ lệ cả nhân vật, đổi mặt, sao chép thẳng weight theo index hoặc tạo lại Meshy. Giữ riêng file đích và ảnh QA để lần sửa sau tìm đúng biến thể.
