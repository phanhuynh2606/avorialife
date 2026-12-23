# Pha chế và Rót trà đá

Hai ca dùng chung `apps/web/public/models/props/pha_che/tea.glb` (1.558.620 byte, 120.548 tam giác trước khi nhân bản cốc). `DrinkBar.tsx` lấy từng mesh theo tên để nghiêng ấm, thay mực nước, di chuyển đá và hiện nguyên liệu. Giữ tên node khi nén. Cốc trên kệ dùng một InstancedMesh. Mức Thấp bày 8 thay cho 26 cốc, bỏ cây, đèn, giỏ quả, chai và bóng của đồ trang trí phụ. Mức này vẫn tải cùng tệp.

## Dựng lại

Chạy ở gốc kho trên Windows với Blender 5.3, phông Arial Italic và gltfpack 1.3.0. Đặt `$out` là đường dẫn tuyệt đối tới thư mục tạm có sẵn ngoài kho. Script ghi đè `tea.blend` và `tea.glb` trong thư mục đó.

```powershell
& "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b -t 2 --python-exit-code 1 -P docs/handoff/assets/props-nghe/tea.py -- $out
gltfpack -i "$out/tea.glb" -o apps/web/public/models/props/pha_che/tea.glb -kn -noq -cc
```

## Số đo ngày 24/12/2026

Đọc `renderer.info.render` trong Edge ở 1366×768, gồm khách đầu tiên. Dựng trực tiếp BaristaShift và TeaShift với trạng thái cố định, không kết nối máy chủ. Pha chế có đá, cốt ở mức 44%, chưa cho sữa và trân châu. Trà đá chưa rót. Trước đây quầy không tải GLB riêng.

| Ca         | Tam giác trước → sau | Lượt vẽ trước → sau | Thấp (tam giác, lượt vẽ) |
| ---------- | -------------------: | ------------------: | -----------------------: |
| Pha chế    |     21.250 → 159.832 |             69 → 35 |               94.584, 32 |
| Rót trà đá |     18.816 → 134.336 |             49 → 18 |               69.088, 15 |

Kiểm tra cả hai ca ở 1440×900, 390×844 và 844×390. Kiểm tra khi giữ phím cách để rót và khi đặt ly có đá trên quầy. Đèn nền trong WorkStage cố định, không chạy chu kỳ ngày đêm.
