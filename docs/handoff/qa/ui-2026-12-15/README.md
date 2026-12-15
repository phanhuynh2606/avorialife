# Kiểm tra 9 mục hình ảnh và giao diện · 15/12/2026

Bản nền `e28a8db6`. Chrome local qua Playwright, WebGL2 trên Intel UHD, giao diện 375×812 và 1280×720. Trang lab tạm gắn các component thật với dữ liệu thử, đã gỡ sau khi kiểm tra. Cảnh dùng GameCanvas và avatar mặc định. Không đăng nhập production, không thay đổi trạng thái Notion.

## Sảnh sát hạch

- [Quầy và camera](https://app.notion.com/p/431c49753825818d964cd3ebc566809b). Đặt nhân vật ở (159, 129), xoay tới góc phương vị 2,88 rad và góc cực 0,896 rad. [Trước sửa](before-hall-turn.jpg), tia giữa khung chạm trần màu `#d9c6a7`, camera cao 5,035 m. Trần bắt đầu ở 4,26 m. Gắn cờ va chạm camera có sẵn lên trần. [Sau sửa](hall-turn.jpg), camera ở 4,161 m và thấy cả nhân vật. Giữ nguyên va chạm đi bộ và bộ điều khiển chung.
- [Biển và nhân viên](https://app.notion.com/p/431c49753825811887cfffe30225ea6a). [Trước sửa](before-ring.jpg) biển bị cắt ở mép trái. [Sau sửa](front.jpg) bảng nằm trên vách phía sau, mặt quầy hạ từ 1,20 m còn 0,96 m, thấy rõ nhân viên và tài liệu. [Nhìn từ cửa](entry.jpg) · [Khu chờ trong sảnh](waiting.jpg) · [Quầy lúc 21 giờ](night-front.jpg) · [Từ sân nhìn vào](night-rear.jpg). Giờ VN được đặt trong trình duyệt. Sảnh dùng đèn riêng cố định nên ảnh ban đêm không kiểm chứng chiếu sáng ngoài phố. Không có ảnh trước sửa ở 21 giờ.

### Kiểm tra bổ sung trên /play

Chrome dùng bản web đã build, API, Socket.IO, Redis và PostgreSQL local. Tài khoản thử có xe, Xu và điểm lưu trước trung tâm. Playwright điều khiển nhân vật bằng bàn phím, dùng đáp án của đề thử để kiểm tra chuyển giai đoạn.

- A1 vào sảnh, nộp 100 Xu, ngồi đúng bàn và qua 7 câu lý thuyết. Nhận xe và [bắt đầu vòng số 8](play-a1-start.jpg). Khi đi lệch khỏi tuyến, [giao diện yêu cầu trả xe](play-a1-off-course.jpg). PostgreSQL ghi `FAILED / off_course` và thời điểm được thi lại. Ví còn 9.900 Xu từ 10.000 Xu, không cấp bằng.
- B trước sửa gặp hai lỗi. Thư Bà Tư đè lên nút đăng ký ở 900×630. Khi dùng bàn phím để xác nhận, API vẫn báo phải đến quầy dù nhân vật đã ở trong vòng. Sau sửa, kiểm tra nút bằng Playwright ở [375×812](play-check-375.jpg) và [900×630](play-check-900.jpg), bấm đăng ký ở 900×630. Ví từ 10.000 Xu còn 9.800 Xu, đúng một giao dịch lệ phí. Mở [đề B](play-b-theory.jpg) và nộp đủ 10 câu, [chuyển sang chuẩn bị thực hành](play-b-safety.jpg).
- Lượt trượt A1 chạy trước hai thay đổi trên, B chạy sau khi build lại web và realtime.

### Qua sa hình A1 và B trên /play

Trên bản đã sửa, dùng hai tài khoản thử mới với 10.000 Xu mỗi tài khoản. Playwright tải bản web local và gắn bộ điều khiển tạm trong trình duyệt. Bộ điều khiển phát vị trí qua game bridge theo tuyến từ `packages/domain/test/driving-course-sim.spec.ts`. Socket.IO, Redis, API chấm thi và PostgreSQL chạy thật. Không ghi thẳng kết quả hoặc bằng vào DB. Lượt này kiểm tra quy trình và kết quả máy chủ, chưa đánh giá độ khó khi tự lái bằng bàn phím hoặc điện thoại.

| Hạng | Kết quả trên web và PostgreSQL | Sổ cái | Ví sau thi |
| --- | --- | --- | --- |
| [A1](play-a1-pass.jpg) | PASSED, đã cấp A1 | 1 lần trừ 100 Xu | 9.900 Xu |
| [B](play-b-pass.jpg) | PASSED, đã cấp B | 1 lần trừ 200 Xu | 9.800 Xu |

### Ca Shipper trên /play

Hai lượt trên Chrome dùng tài khoản thử cấp 50 đã qua nhập môn. Chọn một đơn nông sản do bộ sinh đơn của API tạo và đặt sẵn lên bảng thử. Đi xe đạp từ Trạm Thu Mua đến Trạm Sạc Hàng Trống, khoảng 131 m. Playwright bật ca, [nhận đơn](play-crab-accepted.jpg), lấy hàng, giao và [kết ca](play-crab-summary.jpg). Chuyển động tự động theo tuyến của game qua game bridge. Mỗi lượt có hai phản hồi HTTP 400 khi xác nhận đến điểm, sau đó game tự thử lại thành công. Xem kết quả điều tra bên dưới.

- Cả hai lượt đều nhận 60 Xu cước, 12 Xu boa, trừ 6 Xu phí. Ví tăng từ 10.000 lên 10.066 Xu. Tổng sổ cái theo đơn và thu nhập ròng trong báo cáo ca đều bằng 66 Xu.
- [Trước sửa](play-crab-before.jpg) biên nhận báo +39 XP dù cấp đã tối đa. [Sau sửa](play-crab-receipt.jpg) hiển thị 39 XP đổi thành 39 uy tín nhân vật. PostgreSQL ghi 44 uy tín nhân vật, gồm 39 điểm quy đổi và 5 điểm của đơn. XP hiện tại vẫn bằng 0. Biên nhận cũ không lưu số quy đổi vẫn hiện tổng XP.

## Phố và thú cưng

- [Camera quán Bà Tư](https://app.notion.com/p/42ec49753825815dac8aef1ecf8717c1). [Tiến vào vạch, nhìn xuống](tea.jpg) và nhấn R, không tái hiện tóc che kín màn hình với kiểu tóc mặc định. Chưa thử tóc dài.
- [Nhà Văn Hóa Phường](https://app.notion.com/p/42dc4975382581328b0cfb324df3948c). [Góc đối diện](culture-elevation.jpg) thấy hai tầng, mái ngói, biển tên và khoảng tiếp cận phía trước. Chưa so ảnh trước khi nâng tầng hoặc rà hết va chạm quanh nhà.
- [Nhà và đường Hà Nội](https://app.notion.com/p/42fc49753825817a8f4efb0d73e5f7ca). [Góc chéo từ phố](street.jpg) và test footprint không cho thấy tường chắn đoạn này. Chưa đo chênh lệch draw call hoặc xác nhận hết nhấp nháy trên toàn bộ tuyến.
- [Thú đi theo](https://app.notion.com/p/42cc4975382581bdb938f693a92cf762). Chụp 18 mẫu đi và chạy ở ba cỡ mỗi loài. [Mèo](tabby_cat1walk.jpg) · [Thỏ](white_rabbit1run.jpg) · [Shiba](shiba1run.jpg). Khi chủ đạp xe, lấy 15 khung hình liên tiếp ở cỡ 1. Mỗi loài có 15 bộ góc xoay xương khác nhau, vị trí thay đổi lần lượt 1,37 m, 1,16 m và 1,60 m. Chưa đo độ trượt bàn chân trong pha tiếp đất.

## Giao diện

- [Cài đặt](https://app.notion.com/p/42ec4975382581c1ae18c2e024a31049). [Desktop](settings1280.jpg) · [Mobile](settings375.jpg). Kiểm ba tab đầu. Hiện FPS được giữ sau tải lại và trở về giá trị mặc định khi đặt lại nhóm ở cả hai cỡ. Dải tab cuộn ngang ở 375 px. Chưa kiểm hết tùy chọn, hướng dẫn PWA hoặc nguồn icon.
- [GamePanel, Sheet và Numpad](https://app.notion.com/p/42ec4975382581a48b45e5668b1e2edd). Nút đóng 44×44 px. [Sheet](sheet375.jpg) xuống dòng tiêu đề đúng, Esc đóng bảng. Nhập 37 qua DetailBar ở chế độ [Mua](panelpad375.jpg) và [Bán](sellpad375.jpg) đều trả 37, cả hai cỡ. Dòng mô phỏng phía trên dùng chung chữ “mua”. Chưa giao dịch thật hay kiểm đủ giao diện HUD và popup nông trại.
- [Câu cá V2](https://app.notion.com/p/42ec497538258193b885fe6cd03ac360). Thử chạm quăng, giữ và [nhả](release.jpg) ở 375 px. [Thẻ kết quả](fish-result.jpg) có khối lượng, hạng, XP và kỷ lục. Phản hồi API được mô phỏng riêng cho nhánh đứt dây và bắt được cá. Chưa đo phần thưởng thật hoặc độ mượt trên điện thoại. [Wiki 27](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845) đã có hướng dẫn kéo nhả.

## Kiểm thử

Claude Code GLM qua ORCA báo 27 và 36 test đạt. Build game-client thành công. Cảnh báo Three.js về require. Trong lúc tải cảnh, Next dev cũng ghi cảnh báo React về AssetProgress khi NpcModel đang render. Lượt dùng bản game-client cũ còn báo khóa trùng bai_sat_hach.

```powershell
pnpm exec vitest run apps/web/test/settings.spec.ts apps/web/test/fishing-panel.spec.tsx apps/web/test/hanoi-building-overlap.spec.ts packages/game-config/test/pet-gait.spec.ts apps/api/test/fishing.spec.ts --maxWorkers=1 --reporter=dot
pnpm --filter @avoria/game-client build
pnpm exec vitest run packages/game-client/test/player-camera.spec.ts packages/game-client/test/driving-enclosure.spec.ts packages/game-config/test/driving-exam.spec.ts apps/web/test/driving-theory.spec.tsx --maxWorkers=1 --reporter=dot
pnpm --filter @avoria/web build
pnpm --filter @avoria/web typecheck
pnpm --filter @avoria/web --filter @avoria/game-client lint
```

Build web tạo đủ 31 trang tĩnh và typecheck đạt sau khi gỡ lab. Next cảnh báo thiếu metadataBase cho ảnh chia sẻ. Lint của cả hai package chỉ thoát với mã 0. Prettier báo lệch sẵn ở DrivingGround.tsx và STRUCTURE.md, đối chiếu với HEAD không thấy dòng lệch mới. Bốn tệp còn lại và git diff --check đạt.

## Xác nhận dừng xe Crab

Trước sửa, Chrome nhận HTTP 400 từ POST `/v1/shipper/arrive` với thông báo “Hãy dừng xe đủ thời gian trong vùng điểm lấy hoặc giao hàng”. Xe đứng yên thêm 733 ms thì lần thử lại đạt 201. Lỗi phụ thuộc thời điểm lấy mẫu. Có lượt trước sửa cả hai điểm đều đạt ngay.

Vòng cũ đầy sau 2 giây tính từ lúc dừng trên máy khách. Redis lấy mẫu mỗi 500 ms, nên khoảng giữa mẫu đầu và cuối có thể chưa đủ 2 giây. Vòng mới tính thêm hai nhịp theo cấu hình, mặc định hiển thị 3 giây. API vẫn kiểm tra 2 giây dừng thực tế giữa các mẫu, vị trí, tốc độ, lượt vào phố và xe như cũ. Mất mẫu hoặc mạng chậm vẫn có thể khiến máy chủ từ chối.

Lượt sau sửa ở 720 × 540 đạt 201 ngay lần đầu ở điểm lấy và điểm giao. Phát sinh khách vắng, kịch bản hết thời gian ở bước gọi khách. Không tính lượt này là hoàn tất ca.

Hai lượt sau ở 900 × 630 đều trả 201 ngay lần đầu tại cả hai điểm. Lượt thứ hai ghi nhận ròng 60 Xu, ví và sổ cái khớp nhưng công tắc vẫn bật sau thao tác kết ca tự động. Chưa xác định nguyên nhân. Lượt cuối dùng thao tác DOM trên công tắc, xác minh endedAt trong PostgreSQL, cước 60 + boa 12 − phí 6 = 66 Xu. Ví tăng từ 10.000 lên 10.066, sổ cái, biên nhận và báo cáo ca đều ghi 66 Xu. Nhân vật nhận 44 uy tín, trong đó 39 từ XP.

Tổng ba lượt đến được cả hai điểm có 6/6 POST arrive trả 201, không có 400 hoặc gửi lại. Một lần chuẩn bị khác không tạo được đúng tuyến thử nên chưa chạy đơn. Chưa kiểm tra điện thoại thật.
