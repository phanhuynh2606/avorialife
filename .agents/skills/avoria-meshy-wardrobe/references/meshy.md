# Từ ảnh mẫu tới GLB thô

## Chọn đúng đầu vào

- Có task ID thì tra `get_task` hoặc `meshy_get_task_status` trước. Có GLB thô thì kiểm tra nó trước. Khi cần tìm lại tác vụ đã gửi, dùng `list_tasks` hoặc `meshy_list_tasks`. Sửa cổ áo, gấu, vật liệu hoặc đổi base thường chỉ cần Blender.
- Nếu chỉ có mô tả, dùng công cụ tạo ảnh của phiên để dựng concept. Nếu đã có ảnh rõ, giữ chi tiết người dùng yêu cầu và tận dụng ảnh trực tiếp. Với ảnh đang có nhân vật mặc đồ, tách riêng trang phục bằng công cụ ảnh được phép. Không gửi cả khuôn mặt hay file nhân vật khi chỉ cần hình món đồ.
- Dựng theo tỉ lệ và góc nghỉ của base, nền trơn tương phản, đủ lề, ánh sáng mềm đều. Hạn chế bóng đen cố định dưới nách, bẹn, cổ áo vì bóng in sẵn trên albedo sẽ bị kéo theo UV. Không có sàn, chữ chú thích, móc treo, mannequin hoặc vật che khuất.
- Một ảnh cho một món. Áo và quần tách thành hai tài sản để người dùng có thể phối khác nhau. Chọn ảnh chính diện rõ tay áo. Ảnh lưng và nghiêng chỉ dùng cùng nhau khi các chi tiết, màu, đường may và tỉ lệ nhất quán.

| Món | Chi tiết phải thấy trong ảnh |
|---|---|
| Áo khoác hoặc hoodie | Lỗ cổ, bo tay mở, gấu đủ dài chồng cạp, khoảng trống giữa tay áo và sườn, hướng nẹp và vị trí túi |
| Quần | Cạp, đáy quần, hai ống mở, khoảng cách giữa ống, chiều dài tới giày |
| Giày dép | Gót, đế phẳng, miệng giày hoặc quai để hở, trái và phải tách rời. Có thể tạo một chiếc rồi đối xứng khi thiết kế cho phép |
| Tóc | Phom ngoài, đường chân tóc, gáy, khoảng tai. Phần tiếp xúc da đầu sẽ fit theo đầu trong Blender |

Ví dụ prompt để sửa theo từng thiết kế

```text
Single isolated varsity bomber jacket for a rounded stylized game avatar.
Match the reference shoulder width, sleeve angle and waist length.
Front orthographic product view, sleeves angled down and away from the sides.
Teal brushed wool body, cream matte sleeves, fine orange rib stripes, small
embroidered flower on the wearer's left chest. Open collar, cuffs and waist.
Even diffuse light, plain pale gray background. No person, hands, mannequin,
hanger, extra garment, cast shadow or painted dark armpit shadows.
```

Kiểm tra ảnh trước khi gửi. Nếu lỗ cổ bị bịt hoặc hai ống nhập nhau, sửa ảnh trước để giảm chi phí dựng lại. Chỉ chờ duyệt hình khi người dùng yêu cầu hoặc còn quyết định ảnh hưởng thiết kế hay chi phí.

## Gửi Meshy và tiếp tục khi mất kết nối

Kết nối Meshy riêng trên từng máy. Đọc schema của tool đang có trên máy trước khi chọn tham số. Ví dụ với ảnh local, chỉ dùng một trong hai cách sau.

- `meshy_image_to_3d` nhận `file_path`. Nếu được hỗ trợ, dùng `ai_model=meshy-t2.5` cho Smart Topology. Theo dõi qua `meshy_get_task_status` và tải bằng `meshy_download_model`.
- `image_to_3d` nhận `image_file` hoặc `image_upload_id`. Nếu được hỗ trợ, dùng `ai_model=meshy-smart-topology-latest`. Theo dõi qua `get_task` và tải bằng `download_model`.

1. Đọc giá hiện có của connector Meshy. Nếu có skill `meshy:meshy-3d-generation`, dùng hướng dẫn hiện hành của nó. Kiểm tra `get_balance` hoặc `meshy_check_balance` khi chuẩn bị chi, gồm giá từng bước, số lượng và ngân sách của yêu cầu này. Giá không được liệt kê thì báo chưa rõ. Không lấy giá của Bomber làm giá cố định. Nếu thiếu credit, dừng trước create.
2. Nếu connector yêu cầu chọn model khi người dùng chưa chỉ định, gộp lựa chọn geometry, texture và ngân sách mặt còn thiếu vào một câu. Nêu cặp khuyến nghị và các lựa chọn tương thích theo schema. Giữ phạm vi đã được phép trong yêu cầu hiện tại. Quyền chi của món cũ không tự chuyển sang món mới. Biến thể, tăng độ phân giải hay chạy lại có phí ngoài phạm vi cần được đồng ý trước.
3. Dùng đúng một nguồn ảnh theo schema. Ưu tiên đường dẫn tuyệt đối trên máy. Nếu cần `create_upload`, khai đúng mục đích, định dạng và số byte, PUT đúng headers và dùng ID trả về. Không đưa ảnh lên host công khai để lấy URL. Nhiều góc cùng món có thể dùng Multi-Image to 3D nếu model, chi phí và giới hạn đáp ứng yêu cầu.
4. Với đồ rời game, ưu tiên Smart Topology có đích số mặt ngay từ đầu. Nếu schema hỗ trợ, chọn `topology=triangle`, `should_texture=true`, `texture_model=meshy-n1` và `target_polycount` theo ngân sách đã xác định. Với N1, lấy base color 2K từ ảnh, bỏ `texture_prompt`, `enable_pbr` và quad. Không đặt pose humanoid cho chiếc áo. Mức 6.000 tam giác chỉ là điểm tham khảo cho áo cỡ Bomber. Phân biệt texture 2K với độ phân giải geometry.
5. Nếu tool hỗ trợ `request_id`, ghi ID duy nhất vào ghi chú local trước khi gửi. Ghi `task_id` khi có. Nếu gặp timeout, tra trạng thái hoặc danh sách tác vụ trước. Chỉ gửi lại khi tool bảo đảm chống tạo trùng với cùng ID và tham số trong thời hạn quy định. Khi lỗi cuối cùng, nêu lỗi và chi phí trước khi xin chạy lại nếu cần.
6. Khi thành công, tải GLB một lần, lưu ngoài repo. Kiểm tra đúng file glTF nhị phân, mở được trong Blender, đúng món, có UV và texture cần thiết. Tra lại link khi hết hạn. Không lưu URL ký, header, token hay API key trong repo hoặc báo cáo. Giữ bản thô để fit nhiều base và xử lý lại mà không tạo thêm model.
