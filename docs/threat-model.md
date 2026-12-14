# Mô hình mối đe dọa — Avoria Life

Tài liệu dùng cho review bảo mật (Codex/người). Nguyên tắc gốc nằm ở [AGENTS.md](../AGENTS.md) và [hướng dẫn review bảo mật](../SECURITY.md).

## Tài sản cần bảo vệ

- Tài khoản người chơi: mật khẩu, refresh token (cookie httpOnly `avoria_rt`), phiên đăng nhập (mỗi tài khoản 1 máy qua Redis).
- Tiền tệ và vật phẩm: Xu, Kim Cương, kho đồ, xe, thú cưng, đất/nông trại, phần thưởng nhiệm vụ, giftcode.
- Ví minigame trong realtime (`apps/realtime/src/minigame/wallet-store.ts`).
- Quyền Admin và cấu hình game publish qua Admin (giá, tỉ lệ, thời gian).
- Dữ liệu cá nhân: email, chat, góp ý kèm ảnh.
- Secrets: DB, Redis, JWT, Sentry DSN (chỉ ở biến môi trường, không commit).

## Lối vào (attack surface)

| Lối vào | Nơi | Ai gọi |
|---|---|---|
| REST API | `apps/api` (NestJS) | Trình duyệt người chơi, không tin cậy |
| Realtime Socket.IO | `apps/realtime` (khu vực, chat, nội thất, mini-game, Shipper, sát hạch và khám phá) | Trình duyệt người chơi, không tin cậy |
| Admin API | `/admin/v1/` trong `apps/api/src/modules/admin` | `apps/admin`, chỉ nhân sự nội bộ |
| Worker/BullMQ | `apps/worker` | Job nội bộ, payload phải validate |
| Cấu hình game | `packages/game-config` + publish Admin | Admin |

Hạ tầng: Dokploy + Traefik (có thể Cloudflare phía trước); xem [điều kiện chạy workflow backend](../.github/workflows/deploy-backend.yml) và kiểm tra cấu hình triển khai trên môi trường đích trước khi push `main`.

## Mối đe dọa chính

1. **Gian lận kinh tế**: client gửi giá bán, số thưởng, XP, thời gian cây, tốc độ di chuyển giả. Server phải tự tính từ `game-config`.
2. **Giả mạo chủ sở hữu**: gửi `ownerId`/`playerId` của người khác để thao tác vườn, chuồng, kho, thú cưng. Luôn lấy danh tính từ JWT/socket đã xác thực.
3. **Replay / gửi trùng**: bấm nhiều lần hoặc gửi lại request để nhận thưởng, thu hoạch, mua bán hai lần. Thao tác tiền/kho cần transaction nguyên tử + idempotency (`apps/api/src/common/idempotency.ts`).
4. **Race condition**: hai request song song trừ cùng số dư → âm tiền hoặc nhân đôi vật phẩm.
5. **Leo thang quyền**: người chơi gọi endpoint Admin; Admin thiếu RBAC hoặc audit log.
6. **Chiếm tài khoản**: dò mật khẩu (giới hạn theo IP và email), lộ/đánh cắp refresh token, `trust proxy` sai làm giả IP.
7. **Lạm dụng realtime**: spam chat/di chuyển, payload quá lớn, teleport, gian lận bàn minigame (xem bài đối thủ, đổi kết quả).
8. **Injection & XSS**: raw SQL không tham số hoá, hiển thị tên/chat/góp ý không escape.
9. **Upload độc hại**: ảnh góp ý sai định dạng, quá cỡ.
10. **Lộ thông tin**: log chứa token/mật khẩu, lỗi trả stack trace, Sentry gửi dữ liệu cá nhân.

## Ngoài phạm vi

- Sửa client để xem được dữ liệu công khai sẵn có (vị trí người chơi cùng khu, cấu hình game công khai).
- Lỗi hiển thị thuần tuý phía client không ảnh hưởng dữ liệu server.
