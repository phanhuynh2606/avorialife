# Kiểm tra 9 mục hình ảnh và giao diện · 15/12/2026

## Ảnh mobile mới nhất sau khi thu gọn

### Kiểm tra cuối trên bản build web lúc 17h44

Claude Code GLM chạy build, Playwright và thu log qua ORCA. Codex kiểm tra ảnh và kết quả. Chrome mô phỏng cảm ứng truy cập /play từ bản xuất tĩnh 31 trang, dùng API, Socket.IO, Redis và PostgreSQL local. Không thay JSX hay CSS khi chụp.

- Xoay qua 375×812, 568×320, 812×375 và 320×568. Toàn khu giữ 1,0×, năm bộ lọc không tràn. Chạm ⓘ hiện và ẩn chú thích.
- Mở danh sách, chọn Trạm Thu Mua, kiểm tra thẻ trên [320×568](closing-320.jpg), [375×812](closing-375.jpg) và [568×320](closing-568.jpg). Vùng chạm hai nút cao ít nhất 44 px và không giao nhau. Chạm Chỉ đường đóng bản đồ.
- Mở dự báo và Cửa hàng, chọn hạt giống, xoay ngang lúc đang nhập số lượng. [Bàn phím và nút Xong](closing-pad.jpg) nằm trong màn 667×320. Đóng bàn phím và điện thoại.
- Ngắt mạng 30 giây rồi bật lại. Các request trong lúc ngắt mạng báo ERR_INTERNET_DISCONNECTED như dự kiến. Socket nhận zone:snapshot sau 164 ms trên localhost. Sau đó bấm lên xe, mở [Gọi xe nhanh](closing-drive.jpg) và đóng ở 568×320.

Đạt các bước trên trong mô phỏng. Chưa xác minh thao tác chuyển ứng dụng, khóa màn hình và khôi phục trên Android/iOS thật. Chưa thử đủ mọi chủ đề, bán có hàng hoặc toàn bộ cử chỉ ở từng cảnh. Các ảnh bên dưới ghi lại những vòng kiểm tra trước.

Nút Chỉ đường mới trên màn rộng [320 px](button320false.jpg), [375 px](button375false.jpg), [568 px](button568false.jpg) và [Hủy chỉ đường](button320true.jpg). Kiểm tra riêng thẻ trên Chrome với dữ liệu mẫu, cả hai trạng thái đều nhận chạm trong vùng cao 44 px. Ảnh toàn màn hình bên dưới dùng kiểu nút trước đó.

Thẻ chỉ đường sau khi dàn lại ở [320×568](poi-new320.jpg), [375×812](poi-new375.jpg) và [568×320](poi-new568.jpg). Thử thêm [tên dài không có NPC](poi-long320.jpg). Render riêng JSX của thẻ với dữ liệu mẫu trên bản đồ /play local. Khung không tràn ngang hoặc dọc. Lượt này kiểm tra bố cục, chưa thử lại hành vi bấm nút trên bản build mới.

Chrome mô phỏng cảm ứng trên /play local, nạp CSS trực tiếp sau build. Các mục bên dưới lưu cả ảnh trước sửa để đối chiếu.

- [Dự báo 375×812](miniWeather.jpg) hiện đủ tám mốc. [Gọi xe 568×320](miniCar.jpg) hiện đủ Đi bộ và ba xe thử trong hai hàng cao 44 px. Danh sách dài hơn vẫn cuộn được.
- Bản build mới nhất của bản đồ có [hai nút đóng gọn hơn](card320.jpg). Vòng ngoài 28 px, vùng chạm 44×44 px. Chạm ⓘ để hiện chú thích và thước đo ở [320×568](legend320.jpg) và [568×320](legend568.jpg). Kiểm tra cả 375×812 và 812×375. Chạm lại hoặc nhấn Escape để thu gọn. [Mở lại bản đồ](legendOff.jpg) không tự bật chú thích. Ở 1280×800 chú thích vẫn hiện thường trực.
- Trước khi thu nhỏ nút đóng, đã kiểm tra [Toàn khu](miniMap.jpg) và thẻ Trạm Thu Mua ở [320×568](mini320.jpg), [375×812](mini375.jpg), [568×320](mini568.jpg). Năm bộ lọc vừa một hàng. Khung thẻ, hàng bộ lọc và thanh điều khiển không tràn ở cả ba kích thước.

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

## Kiểm tra giao diện cảm ứng

Dùng Playwright điều khiển Chrome ở chế độ cảm ứng trên /play local, tài khoản thử cấp 50, xe đạp tại Trạm Thu Mua. API, PostgreSQL, Redis và Socket.IO chạy thật. Trong lượt khảo sát, mở từng ứng dụng từ điện thoại, xoay khi cửa sổ còn mở rồi quay về màn hình chính. [21 ứng dụng dọc](mobile-sheet375.jpg) và [21 ứng dụng ngang](mobile-sheet812.jpg) là ảnh trước sửa, chưa kiểm tra hết chức năng bên trong từng ứng dụng.

| Thao tác | Hiện tượng và kết quả |
| --- | --- |
| Điện thoại → Cửa hàng → chọn hạt → chạm số lượng | [Trước](mobile-numL.jpg) vùng cuộn cắt cả hàng đầu và hàng cuối. [Sau](mobile-pad667.jpg) các phím cao 44 px. Xoay khi mở qua 375×812, 667×320, 812×375, 320×568 và 1280×800. Kiểm tra khung và nút Xong nằm trong màn hình, gõ 12 rồi đóng, thử Escape và chạm nền. Không xác nhận mua. |
| Điện thoại → Túi | [Trước](mobile-bag.jpg) chữ Hạt xếp dọc, tiêu đề và lời nhắc quá nhạt. [Sau](mobile-bagnew.jpg) nhãn nằm ngang, chữ đổi theo nền. |
| Đi bộ và xe đạp | [Kéo joystick](mobile-walk.jpg), [lên xe](mobile-drive.jpg), mở chi tiết và gọi xe. Trước sửa, [bảng gọi xe](mobile-swapL.jpg) đẩy nút xuống xe ra khỏi màn hình. Sát quầy, game yêu cầu đỗ xe chỗ thoáng hơn. Chạm giữ Ga để rời quầy rồi xuống xe được. |
| Mất mạng 30 giây | Ở lần khảo sát, sau khi bật mạng lại, Chrome nhận zone:snapshot sau 78 ms, không tải lại trang. Đây là thời gian tới gói dữ liệu trên localhost. |

Chưa kiểm Android/iOS thật, bàn phím hệ điều hành, tai thỏ, WebGPU, thao tác bán có hàng và mọi trạng thái đơn hoặc nhiệm vụ. Chưa xác nhận đầy đủ các tiêu chí trên Notion.

### Kiểm tra lại sau sửa

- Dự báo [trước](mobile-weather.jpg) và [sau](mobile-doneweather.jpg). Khung không tràn ngang ở 320, 375, 568 và 812 px. [Gọi xe ngang 568×320](mobile-donequick.jpg) cuộn danh sách riêng, nút đóng 44×44.
- Bản đồ [trước](mobile-mapP.jpg) và [sau](mobile-overview375.jpg). Chọn Toàn khu rồi đổi lần lượt 375×812, 568×320, 812×375, 320×568, 375×812. Khung, nút đóng và thanh điều khiển nằm trong màn hình, Toàn khu giữ 1,0×. Trước sửa có lượt xoay về dọc tự tăng lên 4,0×.
- Mở danh sách và chọn địa điểm. Sau lần build cuối, nạp lại CSS bản đồ trực tiếp trên trang để kiểm tra thay đổi tách hai nút. Khoảng cách giữa nút đóng thẻ và Chỉ đường là 4 px tại [568×320](mobile-safe568.jpg), [320×568](mobile-safe320.jpg) và 375×812. Chạm đóng thẻ rồi đóng bản đồ thành công.

## Nhịp chân thú cưng

[Bug P1](https://app.notion.com/p/42cc4975382581bdb938f693a92cf762) · Local từ 6ee9fa47. Trước đây nhịp clip dựa trên tốc độ ước lượng và còn quyết định tốc độ tối đa khi đuổi theo xe. Giờ hai giá trị độc lập. Giữ trần bám chủ cũ, chỉnh tốc độ clip theo cỡ thú và quãng đường thực đi được trong frame. Phân bổ lại thời gian từng khoảng keyframe ở clip chạy của Shiba, mèo và clip nhảy của thỏ để chân trước và sau cùng khớp bước. Giữ nguyên thời lượng, pose và GLB dùng chung.

### Độ lệch dọc theo hướng chạy

[Vitest](../../../../packages/game-client/test/pet-stride.spec.ts) lấy 120 mẫu mỗi vòng, đo dịch chuyển đỉnh đã skin dưới mỗi bàn chân ở cỡ chuẩn. Lấy trung vị của các đỉnh trong 6 mm từ đáy bàn chân. Tính pha chịu lực khi chân ở sát mức thấp nhất của chính nó (10 mm), nằm trong 6 mm từ chân thấp nhất và chuyển động về sau liên tục ít nhất 4 mẫu. Mỗi pha cộng độ lệch có dấu giữa quãng đường thân tiến và đế chân lùi. Bảng ghi trị tuyệt đối lớn nhất trong các pha, làm tròn mm, đo bằng script Chrome tạm trên cùng GLB.

| Clip | Trước | Sau |
| --- | ---: | ---: |
| Shiba đi | 84 mm | 13 mm |
| Shiba chạy | 47 mm | 3 mm |
| Mèo đi | 139 mm | 10 mm |
| Mèo chạy | 132 mm | 2 mm |
| Thỏ nhảy khi đi và chạy | 64 mm | 5 mm |

Chọn 15 mm làm ngưỡng regression cho cỡ chuẩn từ kết quả trên. Đây là giới hạn kỹ thuật nội bộ. Phép đo không bao gồm trượt ngang, chuyển clip, đổi hướng gấp hay đoạn nối cuối vòng về đầu vòng. Các pha không trùng hoàn toàn sau khi đổi nhịp.

### Chạy component

Cảnh thử tạm dùng PetCompanion với GLB thật trên Chrome, WebGPU và WebGL2. Mô phỏng chủ đi thẳng ở 1,5 m/s, chạy 2,88 m/s và theo xe 4 m/s. Ba cỡ lần lượt là 0,7 / 1 / 1,4 cho Shiba và 0,7 / 1 / 1,25 cho mèo và thỏ. 54/54 trường hợp ghi nhận 20 góc xoay khác nhau của xương rearToeL qua 20 frame cuối. Thỏ nhỏ dừng tăng tốc ở 3,36 m/s theo trần cũ. Các ảnh lần lượt là [đi](pets-gl-walk.jpg), [chạy](pets-gpu-run.jpg), [theo xe](pets-gpu-bike.jpg). Chưa thử trên điện thoại thật, hai người chơi hay Production.

## Bếp củi nhà cấp 1

Trên /play local, tài khoản thử cấp 2, nhà cấp 1 trong PostgreSQL riêng. Đi từ cổng dọc lối vườn, xoay camera về nhà, thấy [bếp củi cạnh nhà](kitchen-yard.jpg). Bấm Bếp trên HUD, GET /v1/kitchen trả 200. [Lò 1 trống và Lò 2 khóa tới nhà cấp 3](kitchen-play.jpg). [Màn 375 px](kitchen-mobile.jpg). Bảy ảnh món ăn có naturalWidth 128 px gồm bánh mì nướng, cà rốt luộc, canh cà chua, sinh tố dâu, khoai tây chiên, nước ép dưa hấu và kẹo lạc.

DB thử chưa có đầy đủ itemDefinition nên bảng hiện mã một số nguyên liệu. Chưa thử nấu, nhận món hoặc bấm trực tiếp mô hình 3D. Đã đối chiếu S01, S04 trong quest.ts với [trang 28.2](https://app.notion.com/p/415c49753825810dba4bfee029e07aac). [Task đầu game](https://app.notion.com/p/42cc4975382581999ee2ddecc795e6e9) còn telemetry Production.

Đối chiếu Git ngày 15/12 cho thấy [commit 32a6185d ngày 06/12](https://github.com/phanhuynh2606/avorialife/commit/32a6185d5ed51319d9a7fa51579570fa504804b7) đã sửa ba icon. Giữ nguyên cả ba WebP của commit đó.

## Đối chiếu sảnh và Nhà Văn Hóa

### Sảnh sát hạch nhìn từ cửa vào

Dựng lại bằng Chrome WebGL2 1024 × 640. Giữ lab driving-ground trên main, license B, view lobby-driver, camera (161.5, 1.65, 131.2) nhìn về (156.8, 1.55, 124), FOV 48°. Chỉ thay DrivingGround.tsx giữa e28a8db6 và 6ee9fa47 để cô lập thay đổi của 186d5039.

| Giờ Việt Nam | Trước sửa | Sau sửa |
| --- | --- | --- |
| 12h | [Quầy cũ](entry-old-day.jpg) | [Quầy mới](entry-new-day.jpg) |
| 21h | [Quầy cũ](entry-old-night.jpg) | [Quầy mới](entry-new-night.jpg) |

Đặt đồng hồ trình duyệt trước khi tải cảnh. Hai ảnh của mỗi phiên bản có cùng SHA-256 vì sảnh dùng đèn cố định. Ảnh sau cho thấy biển ở vách sau, nhân viên lộ phần thân trên, tài liệu trên quầy và biển KHU CHỜ đủ dấu bên phải. Xem thêm [camera tại vòng check-in](#sảnh-sát-hạch). Lượt này bổ sung ảnh trước sửa lúc 21h còn thiếu ở lượt đầu.

### Nhà Văn Hóa Phường

[Trước nâng tầng](old-culture.jpg) · [Sau nâng tầng](new-culture.jpg) · [Trong game](culture-elevation.jpg)

So GLB từ 32d189ee và 6ee9fa47 dưới cùng ánh sáng WebGL2, camera (9, 7, 30) nhìn về (0, 5, 0), FOV 42°. Chiều cao tăng từ 8,74 lên 12,79 m, hai tầng, cùng mặt bằng 15 × 18 m. Có biển, sân và bậc thềm.

- Dùng serviceBuildingFrame của lô 915, đường từ HANOI_MAP với roadWidth, các nhà procedural và công trình SERVICE_BUILDINGS xung quanh. Shapely không tìm thấy phần chồng lấn. Mép đường gần nhất cách 1,856 m, nhà 1338 cách 0,477 m. Khe này hẹp hơn đường kính nhân vật 0,60 m nên không thể đi xuyên.
- Kiểm lưới 0,1 m theo chiều ngang từ −10 đến 10 m và chiều sâu từ −2 đến 20 m tính từ mặt tiền. Từ điểm (0, 1.2) duyệt bốn hướng qua isWalkable và isPathWalkable. Cả 14.663 điểm đi được đều nối về sân. Cả 282 mẫu trong hai vách đều bị chặn.
- Claude Code GLM chạy `pnpm exec vitest run packages/game-config/test/hanoi-world.spec.ts apps/web/test/hanoi-building-overlap.spec.ts packages/game-client/test/bicycle-dismount.test.ts --maxWorkers=2 --testTimeout=30000` đạt 109/109, có cảnh báo Three.js CJS. Còn thử tay tại Bà Tư và xuống xe trong hẻm.

### Xuống xe trong ngách

Harness tạm dùng xe Sport, chia đều từng đoạn tim ngách thành các phần dài tối đa 1 m, thử trung điểm theo hai chiều. Loại vị trí không đi được hoặc sweepHanoiVehicle báo va chạm. Với 6.455 tư thế hợp lệ trên 174 ngách, pickDismountSpot chọn cửa ưu tiên 5.815 lần, đổi bên 530 lần và từ chối 110 lần. Cả 6.345 điểm đáp đều đạt isWalkable và isPathWalkable. Ngách 750 có cả ca đổi bên và từ chối. Phép kiểm dùng bản đồ tĩnh, chưa thử tay sau tải lại trong /play.

### Độ rõ biển Nhà Văn Hóa

[Trước](new-culture.jpg) · [Sau cùng góc](culture-sign.jpg) · [Góc người chơi trong phố](culture-sign-street.jpg)

Biển cũ ghép cả hai dòng của texture 4:1 vào khung 6,37 × 0,55 m. Bản mới dành nửa trên texture cho biển chính 6,88 × 0,95 m, nửa dưới cho bảng Tràng Thi trên cửa. Kiểm tra dấu tiếng Việt bằng Chrome WebGL2 trong góc cố định ở trên và bản export /lab/city tại (-149.8, 187), ẩn bảng debug và dùng GLB từ public. Chưa kiểm trên thiết bị thật hoặc WebGPU.

Blender 5.3 chạy build-npc-exteriors.py với --only nha_van_hoa rồi optimize-city-glbs.py. Hai lượt xuất chênh 4 byte nhưng ảnh kiểm cùng góc trùng SHA-256. Bản đưa vào public có 178.744 byte, 3.624 tam giác, một material và hai texture KTX2.

### Kiểm tra bổ sung giao diện

- Chrome local chạy trực tiếp saveSettings, loadSettings và module audio. Sau tải lại vẫn giữ Hiện FPS, tiết kiệm pin, FOV 81°, tắt xác nhận tiêu lớn, ẩn nhãn cây, tắt âm chat và âm lượng động cơ 0,42. Âm chat chỉ có công tắc. Chưa kiểm hướng dẫn PWA trên trình duyệt nhúng.
- Hook useProgressiveList trong React với 137 mục trả lần lượt 24, 48, 72, 96, 120, 137. Chưa kiểm cả ba bảng với dữ liệu thật.
- Claude Code GLM báo 97/97 đạt với pnpm exec vitest run apps/web/test/settings.spec.ts apps/web/test/color-preset.spec.tsx apps/web/test/quantity-dialog.spec.tsx apps/web/test/fishing-panel.spec.tsx apps/web/test/farm-visit-steal.spec.ts apps/web/test/hanoi-building-overlap.spec.ts packages/game-config/test/hanoi-world.spec.ts --maxWorkers=2 --testTimeout=30000.

## Nghiệm thu sáu mục cuối ngày

- Claude Code GLM trong Orca báo 44/44 test qua với `pnpm exec vitest run apps/api/test/fishing.spec.ts packages/game-config/test/fishing.spec.ts apps/web/test/quantity-dialog.spec.tsx apps/web/test/fishing-panel.spec.tsx packages/game-client/test/bicycle-dismount.test.ts --maxWorkers=2`. Codex chạy `pnpm --filter @avoria/web build` sau khi chỉnh CSS, TypeScript đạt, xuất 31/31 trang.
- PostgreSQL 17 riêng, 79 migration, Redis local và tài khoản thử cấp 10. Gọi trực tiếp FishingService, ShopService và QuestService trong bản API đã build, đặt presence ở khu câu. Mua 10 mồi hết 20 Xu. Lượt đầu giữ 2 giây làm đứt dây. Lượt sau kéo nhả 5,5 giây bắt Cá Lóc 1,09 kg, Cỡ thường, kỷ lục cá nhân, cộng 44 XP. Gửi lại reel giữ nguyên kết quả và kho. Bán cá được 70 Xu, mua 37 hạt bắp giá 555 Xu. Gửi lại cùng khóa bán và mua vẫn còn 9.495 trên 10.000 Xu ban đầu, 8 mồi và 37 hạt. Không chạy qua HTTP hoặc tài khoản Production.
- Fixture Chrome với component thật và CSS bản build tại 375 × 812 và 1280 × 812. [GamePanel](review-wood375.jpg) và [Sheet](review-sheet1280.jpg) cùng nền #2c2416, tiêu đề dài vừa khung, nút đóng 44 × 44 px. Nhập 37 qua Numpad, bấm Mua và Bán đều gửi 37 cho callback. Desktop có phần tử hd2-left để kích hoạt CSS né HUD. Chưa có biến thể kính slate trong hai component.
- [Hạt](review-seed375.jpg), [phân](review-fert375.jpg), [cây](review-tree375.jpg). Khi hết vật tư, nút mua gửi đúng loại seed và fert. Tăng nút đóng từ 30 lên 44 px ở cả ba trường hợp, kiểm tra không chạm dải tên, không ra khỏi viewport và bấm cách mép trên 5 px gọi đúng callback ở cả hai cỡ.
- [Cài đặt với user-agent Zalo giả lập](review-settings375.jpg) và [trình duyệt thường](review-settings1280.jpg). Tab Tài khoản có cảnh báo Zalo và hướng dẫn PWA tương ứng. Fixture không nối API danh hiệu nên bảng báo lỗi mạng ở phần này.
- Chrome WebGL2 trong /lab/city tại (-141, 98.6), W 420 ms rồi kéo chuột, zoom và nhấn R. [Nhìn xuống](review-tea-look.jpg) và [sau R](review-tea-r.jpg) không thấy tóc che camera. Nhân vật có thể đứng trùng NPC. Đây là Playwright trên lab, chưa phải lượt thử tay trong /play.
- Sau reload /lab/city, chuyển Xe thể thao sang Đi bộ ở [ngõ 9 Nhà Thờ](review-alleyride.jpg) → [đi bộ](review-alleyexit.jpg) và [tiệm hoa](review-wallride.jpg) → [đi bộ](review-wallexit.jpg). Hai điểm không thấy kẹt tường. Lab đổi trực tiếp vehicle, chưa xác nhận thao tác xuống xe trong /play với vật cản đang di chuyển.

### Âm lượng chat và nền Sheet theo quyết định của chủ dự án

Giữ nền gỗ tối đồng bộ Sheet và GamePanel. Bảng ô đất vẫn dùng giấy kem. Bổ sung thanh riêng cho tin nhắn khu vực, giữ công tắc tắt nhanh. Máy chưa lưu mức chat sẽ dùng mức hiệu ứng trước đây để tránh bật lại tiếng trên máy đã tắt.

- [375 px](review-audio375.jpg) · [1280 px](review-audio1280.jpg). Chrome dùng GameSettings thật trong fixture. Hạ Hiệu ứng về 0%, đặt chat 30% bằng bàn phím, tải lại và kiểm tra hai giá trị. Theo dõi AudioBufferSourceNode.start khi phát ui_notify, xác nhận âm chat có phát riêng. Đặt chat 0% không phát thêm. Đặt lại nhóm khôi phục cả hai về 100%.
- `pnpm --filter @avoria/game-client build` và `pnpm --filter @avoria/web build` đạt, 31 trang. `pnpm exec vitest run packages/game-client/test/audio.spec.ts apps/web/test/settings.spec.ts apps/web/test/realtime-chat.spec.ts apps/web/test/color-preset.spec.tsx --maxWorkers=2` đạt 21/21.

### Kiểm tra /play local với API và realtime

Chrome dùng tài khoản tạm trên PostgreSQL và Redis riêng. Playwright chạy bản web export trên localhost.

- Bến Sen, mua mồi rồi quăng, giật và giữ nhả chuột. Mỗi lượt cast, hook và reel đều trả 201. Ở 1280 px bắt Cá Rô Đồng 0,36 kg, sau đó thu về 375 px để chụp [thẻ Trophy](play-mobile.jpg). Quăng lại ở 375 px được [Cỡ lớn 0,27 kg](play-catch375.jpg). Mỗi lượt +17 XP. Chưa thử cảm ứng trên máy thật.
- Quán Bà Tư, đóng hướng dẫn, giữ W 480 ms, [zoom sát](play-line.jpg) rồi [nhấn R](play-reset.jpg). Búi tóc NPC ở mép dưới khi zoom. Không thấy camera lọt vào đầu avatar trong hai ảnh. Còn bước thử tay theo AC.
- Về vườn từng gây TypeError vì click truyền MouseEvent vào afterExit. page.tsx dùng returnToFarm cho CityPoiNav và PlayLoading để gọi leaveCity không có đối số. Sau build, bấm lại từ phố, đợi Vườn nhà hiển thị thêm 6 giây, page_errors rỗng. [Ảnh sau khi về](play-return.jpg). Chưa ép nhánh lỗi màn tải hay đo WebGPU context.
