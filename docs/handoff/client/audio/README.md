# Âm thanh theo cảnh và thao tác

Đối chiếu ngày 21/12/2026 với `apps/web/public/mp3`. Giữ nguyên 71 MP3. Bảng này ghi nguồn theo README đi kèm và [bảng đối chiếu Pixabay](pixabay-manifest.md). Bản ghi cũ liệt kê cả hai nguồn cho `farm_butcher.mp3`. Bảng dùng bản knife-chop theo hồ sơ tải Pixabay, chưa có hàm băm của tệp gốc để xác nhận độc lập.

Nhạc đổi theo giờ game và mưa. Vườn có nền ngày và đêm. Phố thêm tiếng hồ khi đi gần nước. Kênh hiệu ứng điều khiển nền môi trường, thao tác và vật nuôi. Chat, giọng nói, động cơ có kênh riêng. Hai công tắc nhạc và hiệu ứng dùng chung thiết lập âm lượng `avoria.audio.volumes`. Tắt đưa âm lượng về 0, bật lại khôi phục mức trước khi tắt trong cùng bảng. Lần mở bảng sau, nếu vẫn tắt thì bật lại dùng mặc định 60% nhạc, 80% hiệu ứng.

## Phạm vi kiểm tra

Chrome giải mã đủ 71 tệp và kiểm tra có tín hiệu. Ở 375 và 1280 px, trang thử mở bảng âm lượng, chọn nhạc sáng và nền phố. Không có yêu cầu MP3 trước thao tác đầu. Hai công tắc tắt riêng, tải lại vẫn tắt và bật lại đúng mặc định. Bảng bên dưới đối chiếu mã gọi, chưa nghe thử từng thao tác trong game.

Có 69 tệp có đường gọi. Hai tệp còn lại chờ xi nhan và pháo hoa. Chưa xác minh được nguồn Kenney CC0 riêng cho tiếng thỏ. Giữ tiếng thỏ có sẵn trong `PetCompanion` và không tạo thêm âm tổng hợp. Món nước và món luộc nhận diện theo tên tiếng Việt do công thức chưa có trường phương pháp nấu.

## Nguồn và điểm phát

Đường dẫn tính từ `apps/web/public/mp3/`. [Kenney CC0](https://creativecommons.org/publicdomain/zero/1.0/) và [Pixabay Content License](https://pixabay.com/service/license-summary/) áp dụng theo từng dòng. Không phân phối lại âm thanh Pixabay dưới dạng tệp độc lập.

| Tệp | Nguồn | Giấy phép | Khi phát |
| --- | --- | --- | --- |
| `bgm/bgm_sang.mp3` | [VPRODMUSIC_Asia_BGM](https://pixabay.com/vi/music/th%E1%BA%BF-gi%E1%BB%9Bi-vietnam-bamboo-flute-143601/) | Pixabay Content License | Nhạc sáng |
| `bgm/bgm_chieu.mp3` | [AtlasAudio](https://pixabay.com/vi/music/nh%C3%B3m-acoustic-acoustic-guitar-617538/) | Pixabay Content License | Nhạc chiều |
| `bgm/bgm_dem.mp3` | [MarloweMusic](https://pixabay.com/vi/music/k%E1%BB%8Bch-nh%E1%BB%8F-calm-piano-603163/) | Pixabay Content License | Nhạc đêm |
| `bgm/bgm_mua.mp3` | [Kulakovka](https://pixabay.com/vi/music/nh%E1%BB%8Bp-%C4%91%E1%BA%ADp-rainy-day-lofi-614883/) | Pixabay Content License | Nhạc mưa |
| `amb/amb_vuon_ngay.mp3` | [Alex_Jauk](https://pixabay.com/vi/sound-effects/thi%C3%AAn-nhi%C3%AAn-countryside-ambience-207588/) | Pixabay Content License | Vườn ngày |
| `amb/amb_vuon_dem.mp3` | [FayazAhmedSunny](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-sound-of-crickets-at-night-529705/) | Pixabay Content License | Vườn đêm |
| `amb/amb_pho.mp3` | [TRP (Freesound)](https://pixabay.com/vi/sound-effects/th%C3%A0nh-ph%E1%BB%91-hanoi-traffic-horns-microcassette-vietnam-030107-62177/) | Pixabay Content License | Phố |
| `amb/amb_mua.mp3` | [DRAGON-STUDIO](https://pixabay.com/vi/sound-effects/thi%C3%AAn-nhi%C3%AAn-gentle-midday-rain-499668/) | Pixabay Content License | Mưa |
| `amb/amb_ho.mp3` | [TheyLookHere](https://pixabay.com/vi/sound-effects/thi%C3%AAn-nhi%C3%AAn-gentle-ripples-on-a-dark-water-surface-579587/) | Pixabay Content License | Gần hồ |
| `sfx/ui_click.mp3` | [Kenney · click_002.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Bấm nút |
| `sfx/ui_open.mp3` | [Kenney · open_001.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Mở bảng |
| `sfx/ui_close.mp3` | [Kenney · close_001.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Đóng bảng |
| `sfx/ui_tab.mp3` | [Kenney · select_002.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Đổi thẻ |
| `sfx/ui_toggle.mp3` | [Kenney · toggle_002.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Gạt công tắc |
| `sfx/ui_error.mp3` | [Kenney · error_004.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Thao tác lỗi |
| `sfx/ui_notify.mp3` | [Kenney · bong_001.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Chat, quét hàng hoặc chuông bếp |
| `sfx/ui_levelup.mp3` | [Kenney · confirmation_003.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Lên cấp |
| `sfx/ui_quest_done.mp3` | [Kenney · confirmation_002.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Xong nhiệm vụ |
| `sfx/ui_reward.mp3` | [Kenney · handleCoins.ogg](https://kenney.nl/assets/rpg-audio) | CC0 1.0 | Nhận thưởng |
| `sfx/social_heart.mp3` | [Kenney · maximize_003.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Tương tác bạn bè |
| `sfx/game_win.mp3` | [Kenney · confirmation_004.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Thắng ván |
| `sfx/game_lose.mp3` | [Kenney · error_006.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Thua Bầu Cua |
| `sfx/ship_timeout.mp3` | [Kenney · tick_002.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Cảnh báo hết giờ giao |
| `sfx/farm_dig.mp3` | [Kenney · impactSoft_medium_000.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Gieo hạt |
| `sfx/farm_pick.mp3` | [Kenney · pluck_001.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Thu hoạch |
| `sfx/farm_weed.mp3` | [Kenney · cloth1.ogg](https://kenney.nl/assets/rpg-audio) | CC0 1.0 | Chăm cây |
| `sfx/farm_fertilize.mp3` | [Kenney · handleSmallLeather.ogg](https://kenney.nl/assets/rpg-audio) | CC0 1.0 | Bón phân |
| `sfx/farm_egg.mp3` | [Kenney · drop_001.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Thu trứng |
| `sfx/farm_ripe.mp3` | [Kenney · glass_002.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Cây chuyển từ đang lớn sang chín |
| `sfx/cook_done.mp3` | [Kenney · glass_004.ogg](https://kenney.nl/assets/interface-sounds) | CC0 1.0 | Nhận món |
| `sfx/door_open.mp3` | [Kenney · doorOpen_1.ogg](https://kenney.nl/assets/rpg-audio) | CC0 1.0 | Mở cửa xe |
| `sfx/door_close.mp3` | [Kenney · doorClose_1.ogg](https://kenney.nl/assets/rpg-audio) | CC0 1.0 | Đóng cửa xe |
| `sfx/card_deal.mp3` | [Kenney · card-place-1.ogg](https://kenney.nl/assets/casino-audio) | CC0 1.0 | Chia bài |
| `sfx/card_shuffle.mp3` | [Kenney · card-shuffle.ogg](https://kenney.nl/assets/casino-audio) | CC0 1.0 | Bắt đầu chia bài |
| `sfx/chip_bet.mp3` | [Kenney · chips-stack-1.ogg](https://kenney.nl/assets/casino-audio) | CC0 1.0 | Tăng cược Bầu Cua |
| `sfx/piece_place.mp3` | [Kenney · impactWood_light_000.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Đi quân cờ vua không bắt quân |
| `sfx/step_dirt_1.mp3` | [Kenney · footstep_grass_000.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Bước chân đất |
| `sfx/step_dirt_2.mp3` | [Kenney · footstep_grass_001.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Bước chân đất |
| `sfx/step_dirt_3.mp3` | [Kenney · footstep_grass_002.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Bước chân đất |
| `sfx/step_road_1.mp3` | [Kenney · footstep_concrete_000.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Bước chân đường |
| `sfx/step_road_2.mp3` | [Kenney · footstep_concrete_001.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Bước chân đường |
| `sfx/step_road_3.mp3` | [Kenney · footstep_concrete_002.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Bước chân đường |
| `sfx/step_wood_1.mp3` | [Kenney · footstep_wood_000.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Bước chân gỗ |
| `sfx/step_wood_2.mp3` | [Kenney · footstep_wood_001.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Bước chân gỗ |
| `sfx/step_wood_3.mp3` | [Kenney · footstep_wood_002.ogg](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Bước chân gỗ |
| `sfx/animal_chicken.mp3` | [DRAGON-STUDIO](https://pixabay.com/vi/sound-effects/thi%C3%AAn-nhi%C3%AAn-chicken-sounds-487676/) | Pixabay Content License | Mua gà |
| `sfx/animal_duck.mp3` | [DigPro120 (Freesound)](https://pixabay.com/vi/sound-effects/thi%C3%AAn-nhi%C3%AAn-duck-quacking-37392/) | Pixabay Content License | Mua vịt |
| `sfx/animal_cow.mp3` | [DRAGON-STUDIO](https://pixabay.com/vi/sound-effects/thi%C3%AAn-nhi%C3%AAn-cow-moo-390282/) | Pixabay Content License | Mua bò |
| `sfx/animal_pig.mp3` | [krzpia (Freesound)](https://pixabay.com/vi/sound-effects/thi%C3%AAn-nhi%C3%AAn-oink-40664/) | Pixabay Content License | Mua lợn hoặc thu lợn |
| `sfx/animal_dog.mp3` | [Yodguard](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-friendly-small-dog-bark-1-535470/) | Pixabay Content License | Tương tác chó |
| `sfx/animal_cat.mp3` | [DRAGON-STUDIO](https://pixabay.com/vi/sound-effects/thi%C3%AAn-nhi%C3%AAn-cute-cat-meow-472372/) | Pixabay Content License | Tương tác mèo |
| `sfx/farm_feed.mp3` | [masirez](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-beans-pouring-sound-effect-grains-falling-into-bowl-301711/) | Pixabay Content License | Đổ thức ăn |
| `sfx/farm_milk.mp3` | [Freesound Community](https://pixabay.com/vi/sound-effects/h%E1%BB%99-gia-%C4%91%C3%ACnh-065415-daniel-g-pouring-milk-38034/) | Pixabay Content License | Vắt sữa |
| `sfx/farm_butcher.mp3` | [jstan904 (Freesound)](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-knife-chop-100168/) | Pixabay Content License | Giết mổ |
| `sfx/cook_fry.mp3` | [CHEATSman115 (Freesound)](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-sizzle-104894/) | Pixabay Content License | Nấu món khô |
| `sfx/cook_boil.mp3` | [Bricklover (Freesound)](https://pixabay.com/vi/sound-effects/h%E1%BB%99-gia-%C4%91%C3%ACnh-boiling-water-short-96127/) | Pixabay Content License | Nấu món nước hoặc luộc |
| `sfx/fish_cast.mp3` | [paulprit (Freesound)](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-fly-rod-casting-39336/) | Pixabay Content License | Thả câu |
| `sfx/fish_bite.mp3` | [blukotek (Freesound)](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-splash-water-103984/) | Pixabay Content License | Cá cắn |
| `sfx/fish_reel.mp3` | [AudioPapkin](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-old-fishing-reel-fast-rewinding-fishing-line-297884/) | Pixabay Content License | Kéo cần |
| `sfx/fish_catch.mp3` | [paulprit (Freesound)](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-fish-jumping-splash-1-40948/) | Pixabay Content License | Bắt cá |
| `sfx/veh_start.mp3` | [l3hrja](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-starting-scooter-1wav-234658/) | Pixabay Content License | Khởi động xe xăng |
| `sfx/veh_bell.mp3` | [ejah_music](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-bicycle-bell-single-ring-374844/) | Pixabay Content License | Chuông xe đạp |
| `sfx/veh_blinker.mp3` | [MPierluissi (Freesound)](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-vehcar-nissan-sentra-turning-signal-mp-100026/) | Pixabay Content License | Chờ tính năng xi nhan |
| `sfx/veh_brake.mp3` | [Universfield](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-car-braking-153305/) | Pixabay Content License | Phanh xe |
| `sfx/veh_fuel.mp3` | [arunangshubanerjee](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-fuel-pump-transferring-fuel-to-injection-system-358249/) | Pixabay Content License | Đổ xăng |
| `sfx/veh_charge.mp3` | [vacuumfan7072 (Freesound)](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-charger-port-insert-104081/) | Pixabay Content License | Sạc xe |
| `sfx/ship_new_order.mp3` | [Universfield](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-new-notification-014-363678/) | Pixabay Content License | Nhận đơn giao |
| `sfx/ship_done.mp3` | [Universfield](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-cash-register-open-ding-559401/) | Pixabay Content License | Giao xong |
| `sfx/door_shop.mp3` | [ryuuzan (Freesound)](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-ryuuzan-shop-door-bell00-88298/) | Pixabay Content License | Mở cửa hàng |
| `sfx/event_firework.mp3` | [j1987 (Freesound)](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-firework-cluster-90480/) | Pixabay Content License | Chờ sự kiện pháo hoa |
| `sfx/temple_bell.mp3` | [kalsstockmedia](https://pixabay.com/vi/sound-effects/phim-hi%E1%BB%87u-%E1%BB%A9ng-%C4%91%E1%BA%B7c-bi%E1%BB%87t-temple-bells-277268/) | Pixabay Content License | Chuông đền Ngọc Sơn |
