# Tài liệu Avoria Life

Khi đổi máy, mở [REPORT.md](../REPORT.md) trước. Để tìm kết quả kiểm thử, ảnh hoặc biên bản của một tính năng, mở [mục lục bàn giao](handoff/README.md).

## Chọn nơi lưu theo mục đích

Chọn loại tài liệu trước, rồi chọn chủ đề bên trong. Ví dụ, với cùng tính năng đăng nhập, thiết kế phiên nằm trong `engineering/`, hướng dẫn xử lý khi phiên lỗi nằm trong `runbooks/`, còn kết quả thử đăng nhập trên hai máy nằm trong `handoff/`.

| Cần tìm                                           | Nơi lưu                                                                                                           |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Nhật ký công việc trước mỗi commit                | [Báo cáo theo ngày](../REPORT.md) · `reports/YYYY-MM-DD.md`                                                       |
| Ảnh, số đo, kết quả kiểm thử và biên bản bàn giao | [Hồ sơ theo nhóm và tính năng](handoff/README.md#chọn-nơi-lưu)                                                    |
| Quy ước và cách đặt mã nguồn                      | [AGENTS.md](../AGENTS.md) · [Bản đồ repo](engineering/STRUCTURE.md)                                               |
| Kiến trúc và kỹ thuật                             | [Engineering](engineering/) · [Hà Nội](engineering/hanoi-2026.md) · [Windows](engineering/windows-desktop-app.md) |
| Vận hành và bảo mật                               | [Runbooks](runbooks/) · [Mô hình đe dọa](threat-model.md)                                                         |
| Trạng thái và tiêu chí nghiệm thu                 | [Tasks trên Notion](https://app.notion.com/p/1d3ee261266e478bba597a54c00bf5e1)                                    |
| Phương án và kế hoạch                             | [Thiết kế](superpowers/specs/) · [Kế hoạch](superpowers/plans/)                                                   |
| Tài liệu đối chiếu                                | [Nghiên cứu](research/) · [Tham khảo](references/)                                                                |
| Lịch sử                                           | [Báo cáo cũ](handoff/archive/)                                                                                    |

Nếu chưa có chủ đề phù hợp, tạo thư mục con khi có tài liệu đầu tiên. Nếu xuất hiện một loại tài liệu có mục đích riêng chưa được bao phủ, có thể tạo nhóm mới ngay dưới `docs/` và bổ sung vào bảng này cùng [bản đồ repo](engineering/STRUCTURE.md). Dùng tên ngắn dạng `kebab-case` và dẫn liên kết về một bản gốc.

## Bàn giao giữa hai máy

### Trước mỗi commit

1. Lấy ngày theo giờ Việt Nam (UTC+7). Dùng chung một tệp `docs/reports/YYYY-MM-DD.md` cho cả hai máy. Nếu là ngày mới, tạo tệp và thêm liên kết vào đầu [REPORT.md](../REPORT.md) một lần.
2. Thêm một mục ở cuối tệp trước khi commit. Nếu đã có nháp cho đúng phần việc đó, hoàn thiện nháp và bỏ nhãn `Chưa commit`. Giữ nguyên các mục đã commit, kể cả khi cùng ngày và cùng tính năng.
3. Kiểm tra `git status -sb`, đưa báo cáo và phần việc tương ứng vào staging, rồi đọc `git diff --cached`. Khi nội dung khớp và đã được phép, commit chung. Nếu dừng giữa chừng, để lại mục nháp có nhãn `Chưa commit`.

### Trước mỗi push

Dùng `git log --oneline --name-status "@{upstream}..HEAD"` để xem các commit sắp gửi. Với nhánh mới chưa có upstream, đối chiếu từ nhánh gốc đã xác định. Kiểm tra từng phần việc có mục báo cáo tương ứng. Nếu thiếu, ghi bù trong báo cáo hôm nay kèm mã commit cũ và commit bổ sung khi được phép, rồi mới push. Khi đã đủ, không cần thêm mục trùng chỉ vì push.

### Khi đổi máy

Kiểm tra `git status -sb` và bảo toàn việc dở. Khi đúng nhánh, thư mục sạch và đã có upstream, dùng `git pull --ff-only`. Đọc mục cuối của ngày mới nhất trong [REPORT.md](../REPORT.md). Nếu hai máy cùng chỉnh một ngày, giữ các mục từ cả hai nhánh khi hợp nhất. Tệp chưa commit, stash và cấu hình cục bộ không đi theo lần pull.

### Mẫu một mục trong ngày

```md
## HH:mm · Tên việc

Nhánh `tên-nhánh` · Commit nền `mã-ngắn`

- **Đã làm** — Thay đổi chính, tệp liên quan và liên kết task nếu có.
- **Kiểm tra** — Lệnh đã chạy, kết quả, lỗi và phần chưa kiểm.
- **Tiếp theo** — Việc còn dở và bước đầu tiên cho máy nhận.
- **Đồng bộ** — Migration, tên biến môi trường hoặc tệp cần chuyển riêng.
```

Không ghi bí mật, thông tin đăng nhập hay dữ liệu người chơi. Đặt bằng chứng dài ở `docs/handoff/<nhóm>/<tính-năng>/`, liên kết từ báo cáo và cập nhật [mục lục](handoff/README.md). Dùng liên kết tương đối để máy khác mở được dù thư mục dự án nằm ở ổ đĩa khác.
