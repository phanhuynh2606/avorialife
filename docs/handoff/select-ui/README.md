# Đồng bộ dropdown người chơi

## Hiện trạng và nguyên nhân

Quét `apps/web/src` tìm được 24 ô chọn trong 16 component người chơi và 7 ô trong `/lab`. Các trigger người chơi đều đã được phủ CSS theo class hoặc ancestor trong `globals.css`. Phần popup của native select vẫn do browser/OS vẽ nên CSS trigger chưa giải quyết được phản ánh của người dùng.

Không tìm thấy native select trong form đăng nhập, tạo nhân vật hoặc bản đồ. Chọn điểm đến Crab nằm trong `play/NpcRidePanel.tsx`.

## Phạm vi đã thay

| Component trong apps/web/src/components | Ô chọn |
|---|---|
| feedback/FeedbackBoard.tsx | Loại, Sắp xếp |
| TicketForm.tsx | Chủ đề hỗ trợ hoặc loại góp ý |
| GuildPanel.tsx | Giống thần thoại |
| MarketPanel.tsx | Vật phẩm treo bán |
| MarriagePanel.tsx | Vật phẩm, người cầu hôn |
| PhoneEventsCard.tsx | Nông sản đóng góp |
| settings/GameSettings.tsx | Giới hạn FPS |
| settings/TitlePicker.tsx | Danh hiệu hiện trên đầu |
| play/NpcRidePanel.tsx | Điểm đến |
| play/ShipperParcelPanel.tsx | Món trong túi, người nhận |
| minigame/LobbyBoard.tsx | Mức cược |
| minigame/MinigamePanel.tsx | Trò chơi, loại bàn, mức cược, luật tùy chỉnh |
| minigame/boards/TyPhuTradeForm.tsx | Thẻ ra tù, ghế giao dịch |
| minigame/boards/covua.tsx | Phong tốt |
| minigame/boards/cangua.tsx | Chất lượng 3D |
| minigame/boards/typhu.tsx | Chất lượng 3D |

`GameSelect.tsx` dùng chung cho các caller trên, giữ nguyên kiểu value string/number. `game-select.css` tái sử dụng biến `--select-*` và màu của game. Trong `.ph-inline-body`, dropdown kế thừa màu iOS của Điện thoại. Popover top layer tránh clipping bởi panel cuộn, có clamp theo viewport và tự mở lên trên khi thiếu chỗ.

Hỗ trợ ArrowUp/Down, Home/End, Enter, Space, Escape, Tab, click ngoài và focus ra ngoài. Trigger có combobox, list có listbox và option có aria-selected. Mobile dùng vùng chạm tối thiểu 44px. TicketForm giữ FormData và reset sau khi gửi thành công. Chợ kiểm tra vật phẩm đã chọn trước khi gửi để giữ validation khi thay native required.

## Ảnh nghiệm thu

Ảnh chụp Local bằng Chromium, desktop 1280×900 và mobile touch 375×812. Fixture tạm render trực tiếp các production component, mock API chỉ để dựng giao diện. Ảnh trước chụp trigger đóng, ảnh sau mở listbox. Chưa chụp được popup OS của native select bằng screenshot trong trang.

| Chỗ kiểm tra | Desktop trước | Desktop sau | Mobile trước | Mobile sau |
|---|---|---|---|---|
| Crab | [Ảnh](crab-desktop-truoc.png) | [Ảnh](crab-desktop-sau.png) | [Ảnh](crab-mobile-truoc.png) | [Ảnh](crab-mobile-sau.png) |
| Góp ý | [Ảnh](gop-y-desktop-truoc.png) | [Ảnh](gop-y-desktop-sau.png) | [Ảnh](gop-y-mobile-truoc.png) | [Ảnh](gop-y-mobile-sau.png) |
| Hỗ trợ | [Ảnh](ho-tro-desktop-truoc.png) | [Ảnh](ho-tro-desktop-sau.png) | [Ảnh](ho-tro-mobile-truoc.png) | [Ảnh](ho-tro-mobile-sau.png) |
| Cài đặt | [Ảnh](cai-dat-desktop-truoc.png) | [Ảnh](cai-dat-desktop-sau.png) | [Ảnh](cai-dat-mobile-truoc.png) | [Ảnh](cai-dat-mobile-sau.png) |

## Kiểm tra

- `pnpm exec vitest run apps/web` đạt 29 files, 165 tests. Trong đó 3 tests mới kiểm tra keyboard, chọn và FormData, Escape không đóng panel cha, click ngoài, click option và disabled.
- `pnpm lint` exit 0. Các lint scripts hiện tại là no-op nên chưa cung cấp static lint thực tế.
- `git diff --check` đạt.
- `pnpm typecheck` đạt toàn repo sau khi generate Prisma Client.
- `pnpm --filter @avoria/web build` đạt, có warning metadataBase và localStorage từ môi trường hiện tại.
- `pnpm exec prettier --check apps/web/src/components/GameSelect.tsx apps/web/test/game-select.spec.tsx apps/web/src/app/game-select.css` đạt.
- Playwright Python trên static build đạt 8 lượt kiểm tra (4 chỗ × desktop/mobile), xác nhận popup trong viewport, trang không cuộn ngang, chọn bằng click/tap, End cuộn tới cuối danh sách Crab, Enter/Escape và đóng khi bấm ngoài. Fixture tạm đã gỡ khỏi source sau khi chụp.
- Lần typecheck đầu thiếu generated Prisma Client. Đã chạy `pnpm --filter @avoria/database prisma:generate` thành công để khôi phục prerequisite.

## Giới hạn

Ảnh dùng fixture Local với dữ liệu mô phỏng, chưa xác minh luồng có server thật hoặc Production. Chưa kiểm tra thiết bị iOS thật và screen reader. Popover cần browser hỗ trợ Popover API để bảo đảm vượt clipping của ancestor.

Task chỉ đổi UI, không thay mechanic hoặc ConfigDomain nên không cần cập nhật Player Wiki trang 27. Đã thêm dòng tiếng Việt trong entry ngày 09/12/2026 của `whats-new.ts`. Các ô trong `/lab` và `apps/admin` nằm ngoài phạm vi brief.
