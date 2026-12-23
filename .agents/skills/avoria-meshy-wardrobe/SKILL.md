---
name: avoria-meshy-wardrobe
description: "Dựng trang phục thủ công bằng Blender hoặc dùng Meshy cho Avoria Life. Tạo, thay, sửa và kiểm tra tóc, áo, quần, giày dép rời trên base nam hoặc nữ. Dùng khi làm phom áo, chất vải, đổi màu từng phần, sửa xuyên vải, UV, weight hoặc chuyển món đã duyệt sang /lab/wardrobe."
---

# Avoria · Tủ đồ Blender và Meshy

Mục tiêu là một nhân vật nền nam và một nhân vật nền nữ. Người chơi đổi đồ trên cùng khuôn mặt, cơ thể và skeleton của base đã chọn. Mỗi lần thêm áo chỉ tạo hoặc sửa áo. Tái sử dụng thiết kế cho cả hai base nếu phù hợp, kiểm chứng từng base độc lập.

## Xác định việc cần làm

1. Đọc yêu cầu gần nhất, phạm vi và tài sản đã có. Tách rõ **hướng dẫn**, **tạo mới**, **thay mẫu có sẵn**, **sửa fit**, **chuyển sang base khác** và **chỉ kiểm tra**. Nếu chỉ hỏi cách làm hoặc viết skill, dừng ở tài liệu và kiểm tra không làm thay đổi tài sản. Không phát sinh tác vụ trả phí.
2. Xác định base đích, [loại món và cách phối](references/wardrobe-lab.md#phân-biệt-đồ-rời-đầm-liền-và-preset), slot bị chiếm, mã món, nguồn nếu có, kiểu dáng, chất liệu và nơi bàn giao. Đầm liền là một món rời chiếm cả áo và quần. Giày và phụ kiện vẫn đổi độc lập. Tra file hiện có trước khi hỏi. Mặc định duyệt trong Blender trước khi chuyển sang Lab.
3. Với Avoria, đọc [cách thay đồ và kiểm tra hai base](references/wardrobe-lab.md) trước khi gắn đồ. Kiểm tra trạng thái thật của từng base. Một preset đủ xương vẫn có thể có quần áo dính liền vào thân. Nếu thiếu base đích, ghi rõ phần chưa thể thử. Không tự tạo cơ thể mới hoặc chọn một preset thay thế.
4. Dùng `avoria-meshy-3d` cho mỹ thuật chung nếu có. Luồng dựng nguyên người và `avoria-avatar-pipeline` áp dụng khi người dùng yêu cầu preset nguyên bộ. Với món rời, giữ rig sẵn có, tránh chạy auto-rig humanoid trên áo, tạo lại đầu, hoặc ghi đè `anims.glb`.

## Toàn bộ quy trình một món đồ

1. **Chốt món** — loại, slot, nam hay nữ, ô nhuộm và ảnh mẫu. Duyệt ảnh trước khi dựng.
2. **Dựng** — thủ công trong Blender hoặc [Meshy](references/meshy.md). Mỗi món một mesh, giữ GLB thô ngoài repo.
3. **Fit và chuyển weight** trên từng base theo [quy trình Blender](references/blender-fit.md). Món chung là một mã với hai bản fit.
4. **Vải và ô nhuộm** — dùng vải lặp trong `fabric22.py`, khai `extras.dye`, không dựa vào node noise.
5. **Thử dáng của game** — đi, chạy, ngồi, lái xe, làm vườn. Sửa xuyên vải ở nguồn.
6. **Duyệt trong Blender**, rồi cập nhật `LatestFile`. File này phải chứa đúng bản đã xuất vào game, kể cả các lần sửa nhỏ về sau.
7. **Giảm lưới và xuất** ra thư mục tạm bằng `scripts/export-wardrobe.py`, kiểm bằng `check-wardrobe.py`, rồi mới chép vào `public`.
8. **Đăng ký** — nhãn, vùng chiếm chỗ và bộ màu trong `packages/game-config/src/wardrobe/`, tăng `VERSION` ở `packages/game-client/src/avatar/OutfitParts.tsx`. Giá Xu nằm trong config, cần chủ dự án chốt.
9. **Kiểm trong Lab và trong game** — đổi qua lại, đổi màu, ngồi xe, rồi chạy `wardrobe.spec.ts`, `wardrobe-catalog.spec.ts` và `wardrobe-lab.spec.ts`.

## Thực hiện theo nguồn

- **Dựng thủ công trong Blender** — khi người dùng muốn làm tay hoặc cần một phom dễ tái sử dụng và đổi màu, theo [quy trình dựng áo thủ công](references/blender-fit.md#dựng-áo-thủ-công). Có thể dùng Blender MCP và Python để dựng lưới. Không gọi Meshy hay dịch vụ tạo ảnh. Khi so sánh hai cách, giữ cùng base, pose, camera và ánh sáng.
- **Đã có GLB, file Blender hoặc tác vụ Meshy** — ưu tiên dùng lại. Sửa vệt màu, cổ, gấu, xuyên da hay weight tại nguồn. Khi đổi base, lấy bản thiết kế sạch, fit lại và chuyển weight theo rig đích. Không tạo lại bằng Meshy chỉ vì khác số đo.
- **Tạo mới bằng Meshy** — theo [ảnh mẫu và tác vụ Meshy](references/meshy.md). Lấy reference đúng tư thế của base để đo. Ảnh đưa vào Image-to-3D chỉ chứa món đồ. Giữ file thiết kế và GLB thô ngoài repo.
- **Cần thử trực quan** — dùng Blender MCP cho cảnh đang mở. Xác nhận đúng đường dẫn, chế độ, rig, item và thay đổi chưa lưu. Sao lưu file trên đĩa và bản sao phiên làm việc trước khi sửa file thật. Nếu đang mở file khác, làm việc trên bản sao riêng, tránh mất cảnh của người dùng. Dùng Blender background cho xuất và kiểm tra nặng.
- **Fit và rig** — theo [quy trình Blender](references/blender-fit.md). Gắn vào rig đích trong rest pose, sửa mép và nếp gập, kiểm tra chuyển động, rồi mới tối ưu. Giữ UV, nếp, logo và chất liệu khi đổi tỉ lệ.

## Điều kiện bàn giao

- **Duyệt trong Blender trước** — khi làm hoặc sửa mẫu áo, chỉnh phom và thử chuyển động ngay trong Blender, lưu bản xem riêng rồi chờ người dùng duyệt. Để tiết kiệm credit Codex, chỉ xuất GLB và kiểm tra Lab sau khi người dùng đồng ý chuyển, trừ khi họ đã yêu cầu làm liền cả hai bước. Gộp các áo đã duyệt vào một lượt.
- **Sau khi duyệt và có yêu cầu chuyển** — xuất vào thư mục tạm. Dùng [hướng dẫn Lab](references/wardrobe-lab.md) để chạy `scripts/check-wardrobe.py` kèm skill và so sánh với mẫu đang dùng. Lỗi phải quay về đúng bước gây ra, sửa xong chạy lại. Không thay món đang hoạt động bằng bản chưa kiểm tra.
- Khi phạm vi gồm Lab, thử thay vào, tháo, mặc lại, đổi món trong lúc chuyển động. Chụp cùng pose và góc máy, gồm cận điểm khó. Kiểm cả hai phía cơ thể. Xem lại file đã nén trên web vì vật liệu Blender và glTF có thể khác nhau.
- Báo bằng tiếng Việt. Nêu đường dẫn nguồn, bản sao, mã và slot, từng base đã thử, phần tái sử dụng, phần do Meshy tạo, credit thực nếu biết, số tam giác, primitive, kích thước GLB và ảnh kiểm chứng. Nêu cụ thể lỗi còn lại hoặc phần chưa thử. Khi cần tiếp tục, để lại mã tác vụ và cách tái hiện tại thư mục làm việc riêng của món.
- Giữ thử nghiệm tách khỏi game thật. Chỉ đăng ký cửa hàng, inventory, giá, config hay triển khai khi được yêu cầu riêng. Tủ đồ hai base đã vào game từ 23/12/2026, nên sửa GLB trong `public` rồi push lên main là người chơi thấy ngay.
