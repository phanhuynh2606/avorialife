Nhiệm vụ: gắn chân dung NPC vào giao diện (repo avorialife). Đọc AGENTS.md và docs/engineering/STRUCTURE.md trước. Dùng skill `avoria-game-client` + `ponytail`. KHÔNG commit, KHÔNG `git add -A`; chỉ sửa file liên quan.

## Tài sản đã có
`apps/web/public/icons/npc/<code>.webp` (256×256, nền trong suốt, chân dung ngang ngực, căn đáy), 13 file:
npc_ba_tu, npc_anh_tin, npc_chu_sau, npc_bac_ba, npc_co_mai, npc_anh_phuc, npc_bs_tam, npc_co_hoa,
npc_di_ut, npc_chi_lan, npc_chu_bay, npc_ong_nam, npc_anh_khoa.

## Việc cần làm
1. `apps/web/src/components/StoryDialog.tsx`: bảng `NPC_IMG` hiện chỉ có 3 NPC. Lưu ý mã cốt truyện (quest.ts) khác mã thành phố:
   `bac_si_tam` → `npc_bs_tam`; các mã còn lại = `npc_` + mã (ba_tu, chu_sau, anh_tin, chi_lan, bac_ba, co_hoa, co_mai, ong_nam, chu_bay, anh_khoa).
   Thay bảng tay bằng một hàm/biểu thức ngắn sinh đường dẫn (chỉ ngoại lệ `bac_si_tam`). `chi_ngan` chưa có ảnh → giữ fallback linh vật hiện có.
2. `apps/web/src/components/NpcShopPanel.tsx`: nếu panel có hiển thị NPC (tên/vai trò) thì thêm chân dung `/icons/npc/<npcCode>.webp` cạnh tên. Lấy mã NPC từ dữ liệu POI có sẵn (`POIS[].npc` trong packages/game-config/src/world.ts), không hard-code danh sách.
3. `apps/web/src/components/MarketPanel.tsx`: tab "Bác Ba" hiện chân dung `npc_bac_ba.webp` ở đầu tab.
4. Tìm chỗ khác đang hiện tên NPC kèm emoji/linh vật (grep `NPC_NAME`, `npc:`, `npc_`) và dùng chân dung nếu hợp lý; liệt kê trong báo cáo những chỗ bỏ qua và lý do.
5. Ảnh chân dung là ngang ngực: hiển thị trong khung tròn/bo góc với `object-fit: cover; object-position: top` để mặt không bị cắt. Tái dùng style/khung avatar có sẵn trong repo nếu có (ui.tsx, globals.css), không tạo component mới nếu không cần.
6. Không có ảnh (404) thì không vỡ layout: `onError` ẩn ảnh hoặc dùng fallback hiện tại.

## Kiểm tra
- `pnpm --filter web exec tsc --noEmit -p .` và test liên quan nếu có.
- Chạy web, chụp màn hình StoryDialog + NpcShopPanel + tab Bác Ba (nếu chạy được) lưu vào `design/icon-redesign/screens/`.

## Báo cáo (tiếng Việt, ngắn)
File đã sửa, chỗ đã gắn chân dung, chỗ bỏ qua, kết quả typecheck/test, đường dẫn ảnh chụp.
