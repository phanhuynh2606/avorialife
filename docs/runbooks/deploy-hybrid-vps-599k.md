# Kế Hoạch Deploy Avoria Life — Mô Hình Hybrid (VPS 599K + Free Tier)

> **Mục tiêu:** Vận hành đầy đủ toàn bộ hệ thống Avoria Life (Web 3D, Admin, API, Realtime, Worker, PostgreSQL/PostGIS, Redis) ổn định cho giai đoạn **dev / staging / closed beta (~50–100+ CCU tại Việt Nam)** với chi phí tối thiểu (~599k/năm VPS + tên miền).

> **Ghi chú tên miền (2026-11-30):**
> - **Tên miền tạm đang dùng:** `bkscloud.cyou` (gợi ý tách subdomain để tránh trùng với service khác trên cùng VPS: `xomvuon.bkscloud.cyou`, `admin-xv.bkscloud.cyou`, `api-xv.bkscloud.cyou`, `ws-xv.bkscloud.cyou`).
> - **Tên miền chính thức dự kiến mua sau:** `xomvuon.com` (đã kiểm tra RDAP chưa đăng ký tại thời điểm ghi chú).

---

## 1. Kiến trúc tổng quan

Tách **Frontend & Asset 3D (~44 MB)** ra CDN miễn phí để tránh build nặng và triệt tiêu giới hạn **mạng quốc tế 10 Mbps** của VPS. VPS 599K chỉ tập trung chạy **Backend + Realtime + Worker + DB + Redis** trên cùng mạng nội bộ (độ trễ DB ~0 ms, đường truyền trong nước 200 Mbps).

```mermaid
flowchart LR
  User["Người chơi (VN)"] -->|"HTTPS (CDN toàn cầu)"| Web["apps/web\nVercel / CF Pages"]
  AdminUser["Quản trị viên"] -->|"HTTPS (CDN)"| Admin["apps/admin\nVercel / CF Pages"]
  User -->|"HTTPS REST\n(VN 200Mbps - DNS Only)"| Caddy["Caddy Proxy (SSL)\nVPS 599K"]
  User -->|"WSS Socket.IO\n(VN 200Mbps - DNS Only)"| Caddy
  AdminUser -->|"HTTPS /admin"| Caddy

  subgraph VPS["VPS 599K (2 vCPU · 4 GB RAM · 50 GB SSD)"]
    Caddy --> API["apps/api :4000\n(NestJS)"]
    Caddy --> RT["apps/realtime :4001\n(Socket.IO)"]
    Worker["apps/worker\n(BullMQ)"]
    API --> PG["PostgreSQL 16 + PostGIS"]
    RT --> PG
    Worker --> PG
    API --> Redis["Redis 7"]
    RT --> Redis
    Worker --> Redis
  end

  GHA["GitHub Actions\n(Build miễn phí)"] -->|"Push image / artifact"| VPS
  PG -->|"Cron pg_dump hằng đêm"| R2["Cloudflare R2\n(Backup miễn phí)"]
```

### Ngân sách RAM dự kiến trên VPS 4 GB

| Thành phần | Giới hạn RAM (`mem_limit`) | RAM thực tế tải nhẹ | Ghi chú |
|---|---:|---:|---|
| OS (Ubuntu 24.04) + Docker + Caddy | — | ~350 MB | Thêm **4 GB Swap** làm vùng đệm |
| `postgres` (`postgis/postgis:16-3.4`) | 1024 MB | ~450–700 MB | `shared_buffers=256MB`, `work_mem=4MB` |
| `redis` (`redis:7-alpine`) | 256 MB | ~100–180 MB | `--maxmemory 192mb --maxmemory-policy allkeys-lru` |
| `api` (`@avoria/api`) | 512 MB | ~220–320 MB | `NODE_OPTIONS=--max-old-space-size=384` |
| `realtime` (`@avoria/realtime`) | 512 MB | ~160–260 MB | Đặt `MINIGAME_BOT_THREADS=1` để giữ CPU cho 2 vCPU |
| `worker` (`@avoria/worker`) | 384 MB | ~140–200 MB | `NODE_OPTIONS=--max-old-space-size=256` |
| **Tổng cộng** | **2.68 GB** | **~1.4 – 2.0 GB** | **Còn trống ~2 GB cho OS page cache & tải tăng đột biến** |

---

## 2. Quy hoạch Tên miền & DNS (Bắt buộc đọc kỹ)

Trong [auth.controller.ts](../../apps/api/src/modules/auth/auth.controller.ts), refresh token dùng cookie `avoria_rt` với cấu hình `httpOnly: true`, `sameSite: "strict"`, `secure: true` (khi `NODE_ENV=production`).

> **Ràng buộc bắt buộc:** Frontend và API **phải dùng chung 1 tên miền gốc** (cùng eTLD+1) và chạy **HTTPS**. Nếu để frontend chạy ở `*.vercel.app` còn API ở `api.tenmien.com` thì trình duyệt sẽ chặn hoàn toàn cookie đăng nhập (`sameSite: "strict"`).

| Subdomain | Trỏ về | Proxy Cloudflare | Mục đích |
|---|---|---|---|
| `tenmien.com` (hoặc `play.tenmien.com`) | Vercel / CF Pages | Tùy chọn | `apps/web` — Web game 3D |
| `admin.tenmien.com` | Vercel / CF Pages | Tùy chọn | `apps/admin` — Bảng quản trị nội bộ |
| `api.tenmien.com` | IPv4 VPS 599K | **TẮT (DNS Only / Mây xám)** | `apps/api` — REST API |
| `ws.tenmien.com` | IPv4 VPS 599K | **TẮT (DNS Only / Mây xám)** | `apps/realtime` — Socket.IO |
| *(Sau này)* `assets.tenmien.com` | Cloudflare R2 | **BẬT (Proxied)** | Asset 3D `.glb` khi vượt >100 MB |

**Tại sao phải TẮT Proxy Cloudflare cho `api` và `ws`?**
Cloudflare bản miễn phí thường định tuyến người chơi VN qua POP Singapore/Hong Kong rồi mới nối về VPS VN → traffic bị tính là **băng thông quốc tế (10 Mbps)** thay vì **trong nước (200 Mbps)**. Để **DNS Only** giúp người chơi VN nối trực tiếp vào VPS với tốc độ 200 Mbps và ping WebSocket ~10–25 ms.

---

## 3. Biến môi trường cần chuẩn bị

### A. Trên VPS (`/opt/avoria/.env` — chmod `600`, không commit lên Git)

Đối chiếu theo [`.env.example`](../../.env.example), [`apps/api/src/main.ts`](../../apps/api/src/main.ts) và [`apps/realtime/src/index.ts`](../../apps/realtime/src/index.ts):

```env
NODE_ENV=production

# PostgreSQL (nội bộ Docker network)
POSTGRES_USER=avoria_prod
POSTGRES_PASSWORD=<sinh chuỗi ngẫu nhiên 32 ký tự>
POSTGRES_DB=avoria_db
DATABASE_URL=postgresql://avoria_prod:<POSTGRES_PASSWORD>@postgres:5432/avoria_db?schema=public&connection_limit=15

# Redis (nội bộ Docker network — bắt buộc đặt mật khẩu)
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=<sinh chuỗi ngẫu nhiên 32 ký tự>

# Ports nội bộ
API_PORT=4000
REALTIME_PORT=4001
WORKER_PORT=4002

# CORS + Cookie origins (khớp chính xác domain FE)
WEB_ORIGINS=https://tenmien.com,https://admin.tenmien.com

# 3 secret BẮT BUỘC khác nhau hoàn toàn (sinh bằng: openssl rand -hex 32)
JWT_SECRET=<secret-1>
JWT_EXPIRES_IN=1h
JWT_REFRESH_SECRET=<secret-2>
ADMIN_JWT_SECRET=<secret-3>
# Sentry (OPS-01): DSN project avoria-server, dùng chung cho api/realtime/worker
SENTRY_DSN=<DSN avoria-server>
# Cloudflare bật Proxied (đám mây cam) trước Traefik = 2 lớp proxy; tắt proxy Cloudflare thì đặt 1
TRUST_PROXY_HOPS=2

# Tối ưu cho 2 vCPU (mặc định là 2, giảm xuống 1 để không giành CPU với Socket.IO)
MINIGAME_BOT_THREADS=1
```

### B. Trên Vercel / Cloudflare Pages

**Project 1 — `apps/web`:**
- `NEXT_PUBLIC_API_URL=https://api.tenmien.com`
- `NEXT_PUBLIC_REALTIME_URL=https://ws.tenmien.com`
- `NEXT_PUBLIC_SENTRY_DSN=<DSN project avoria-web>` (Sentry → Settings → Projects → avoria-web → Client Keys)

**Project 2 — `apps/admin`:**
- `NEXT_PUBLIC_ADMIN_API_URL=https://api.tenmien.com/admin`

---

## 4. Lộ trình triển khai từng bước

### Giai đoạn 1 — Chuẩn bị VPS 599K (Ubuntu 24.04 LTS)

1. **Bảo mật SSH & Firewall:**
   - Tạo user non-root (`deploy`), tắt đăng nhập root bằng mật khẩu, dùng SSH key.
   - Mở duy nhất 3 cổng trên UFW: `22` (SSH), `80` (HTTP redirect), `443` (HTTPS/WSS). **Tuyệt đối không mở cổng `5432`, `6379`, `4000`, `4001` ra ngoài internet.**
2. **Tạo 4 GB Swap** (chống OOM khi có đột biến):
   ```bash
   sudo fallocate -l 4G /swapfile
   sudo chmod 600 /swapfile
   sudo mkswap /swapfile
   sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   sudo sysctl vm.swappiness=10
   ```
3. **Cài Docker Engine + Docker Compose plugin** và giới hạn kích thước log Docker mặc định (`/etc/docker/daemon.json` với `max-size: "10m"`, `max-file: "3"`) để tránh đầy ổ 50 GB.

### Giai đoạn 2 — Chuẩn bị Docker & Reverse Proxy trong repo

Trước khi deploy lần đầu, cần bổ sung 3 tệp hạ tầng nhỏ vào `infra/`:

1. **`infra/docker/backend.Dockerfile` (multi-stage build):**
   - Stage builder (chạy trên **GitHub Actions**, không chạy trên VPS): `node:22-alpine` + `pnpm@11.17.0`, cài dependencies, chạy `pnpm --filter @avoria/database prisma:generate`, build các package dùng chung (`shared`, `contracts`, `game-config`, `domain`, `database`) và 3 app backend (`api`, `realtime`, `worker`).
   - Stage runner: chỉ giữ `node_modules` production + `dist/` (ảnh gọn nhẹ ~250–350 MB, pull nhanh kể cả khi mạng quốc tế 10 Mbps).
2. **`infra/compose/docker-compose.prod.yml`:**
   - Định nghĩa 6 service trên cùng bridge network nội bộ: `postgres`, `redis`, `api`, `realtime`, `worker`, `caddy`.
   - Gắn `mem_limit` theo bảng ngân sách RAM ở Mục 1.
   - Cho `realtime` đặt **`stop_grace_period: 15s`** để khớp cơ chế graceful shutdown lưu checkpoint vị trí người chơi (`SIGTERM` 8 giây trong [`apps/realtime/src/index.ts`](../../apps/realtime/src/index.ts)).
   - Cấu hình `healthcheck` cho `realtime` (`GET http://localhost:4001/health`) và `postgres`/`redis`.
3. **`infra/reverse-proxy/Caddyfile`:**
   - Tự động cấp & gia hạn chứng chỉ SSL Let's Encrypt miễn phí:
   ```caddy
   api.tenmien.com {
       reverse_proxy api:4000
   }

   ws.tenmien.com {
       reverse_proxy realtime:4001
   }
   ```

### Giai đoạn 3 — Thiết lập CI/CD trên GitHub Actions (Không build trên VPS)

Tạo workflow `.github/workflows/deploy-backend.yml` (chạy khi push tag hoặc kích hoạt thủ công `workflow_dispatch`):

1. Chạy `pnpm typecheck && pnpm test` để chặn code lỗi trước khi ra server.
2. Build 1 image backend duy nhất (`ghcr.io/<org>/avoria-backend:<sha>`) dùng chung cho `api`, `realtime`, `worker` (khác mỗi `command: node apps/<tên>/dist/...` — **tiết kiệm 3 lần dung lượng ổ cứng và 3 lần thời gian `docker pull` trên mạng quốc tế 10 Mbps**!).
3. SSH vào VPS 599K thực hiện tuần tự:
   ```bash
   docker compose -f docker-compose.prod.yml pull
   # Chạy migration an toàn trước khi bật code mới (không bao giờ chạy migrate dev trên prod)
   docker compose -f docker-compose.prod.yml run --rm api pnpm --filter @avoria/database exec prisma migrate deploy
   docker compose -f docker-compose.prod.yml up -d --remove-orphans
   docker image prune -f --filter "until=72h"
   ```

> **Mẹo né chậm mạng quốc tế 10 Mbps khi deploy:** Dùng chung **1 Docker image duy nhất** cho cả `api`, `realtime`, `worker` với layer `node_modules` tách riêng khỏi layer `dist/`. Mỗi lần cập nhật code mới, VPS chỉ phải tải phần layer `dist/` (~2–5 MB) → mất dưới **5 giây**!

### Giai đoạn 4 — Deploy Frontend lên Vercel (hoặc Cloudflare Pages)

1. Tạo **2 project riêng** nối vào cùng Git repository:
   - **Web (`apps/web`):** Root Directory `apps/web`, Install Command `pnpm install --frozen-lockfile` (tại root monorepo), Build Command `pnpm --filter @avoria/web... build`.
   - **Admin (`apps/admin`):** Root Directory `apps/admin`, Build Command `pnpm --filter @avoria/admin... build`.
2. Gắn Custom Domain (`tenmien.com`, `admin.tenmien.com`) và nhập biến môi trường ở Mục 3B.
3. Khuyến nghị bảo vệ thêm `admin.tenmien.com` bằng Cloudflare Access hoặc giới hạn IP nếu cần (song song với RBAC đã kiểm tra phía server).

### Giai đoạn 5 — Backup tự động & Giám sát nhẹ

Vì gói VPS 599K không có sẵn backup tuần:

1. Tạo bucket **Cloudflare R2** miễn phí (10 GB storage, miễn phí băng thông).
2. Cài `rclone` trên VPS và đặt cronjob `03:00` mỗi đêm:
   - Chạy `pg_dump -Fc` xuất bản nén database Avoria Life.
   - Đẩy file lên R2, giữ bản sao 14 ngày gần nhất và xóa file cũ hơn trên VPS.
3. Tạo miễn phí 2 monitor trên **UptimeRobot** kiểm tra mỗi 5 phút:
   - `https://ws.tenmien.com/health`
   - `https://tenmien.com`

---

## 5. Checklist kiểm thử sau khi deploy (Smoke Test)

- [ ] **SSL & Routing:** `https://tenmien.com`, `https://admin.tenmien.com`, `https://api.tenmien.com`, `https://ws.tenmien.com/health` đều trả chứng chỉ HTTPS hợp lệ.
- [ ] **Auth Cookie (`sameSite: "strict"`):** Đăng ký / đăng nhập trên `https://tenmien.com`, bấm **F5 tải lại trang** → kiểm tra DevTools Network gọi `POST /v1/auth/refresh` trả `200 OK` (không bị văng ra trang login). Test lại trên cả Chrome và Safari/iOS.
- [ ] **Realtime & Multiplayer:** Mở 2 trình duyệt khác tài khoản vào thành phố → thấy nhân vật di chuyển mượt, chat và emote đồng bộ; mở thử 1 bàn mini-game với bot xem CPU có bị nghẽn không.
- [ ] **Graceful Shutdown:** Chạy `docker compose restart realtime` trong khi đang đứng ở phố → kiểm tra log có lưu checkpoint và không lỗi DB.
- [ ] **Worker:** Kiểm tra log container `worker` kết nối Redis thành công, đã đăng ký lịch `chat-retention`.
- [ ] **Tài nguyên VPS:** Chạy `docker stats --no-stream` và `free -h` xác nhận tổng RAM đang dùng < 2.5 GB, chưa ăn vào Swap.

---

## 6. Khi nào cần nâng cấp (Không over-engineer sớm)

| Dấu hiệu thực tế | Hành động nâng cấp gọn nhất |
|---|---|
| Thư mục `apps/web/public/models` vượt > 100 MB hoặc deploy Vercel chậm | Chuyển asset `.glb` sang **Cloudflare R2** (`assets.tenmien.com`) |
| CPU VPS liên tục > 70% hoặc RAM > 3.3 GB (thường ở mức > 80–120 CCU) | Đổi sang VPS **4 vCPU / 6–10 GB RAM** (chỉ cần restore file `pg_dump` từ R2, đổi 2 bản ghi DNS `api` & `ws` — downtime < 15 phút, FE không cần động vào) |
| Có người chơi quốc tế phàn nàn lag REST/WS | Chuyển VPS backend sang gói có băng thông quốc tế tốt hơn (Singapore/VN quốc tế cao) |
