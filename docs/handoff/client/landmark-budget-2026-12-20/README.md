# Ngân sách công trình Hà Nội · 20/12/2026

So với bfc4a6ca. Ba cột đầu tính theo cảnh hiển thị, cột cuối tính cả tệp GLB.

| Công trình | Tam giác gốc → xa | Material gốc → xa | Texture gốc → xa | Byte gốc → mới |
|---|---:|---:|---:|---:|
| apricot_hotel · [trước](old_apricot_hotel.jpg) · [sau](new_apricot_hotel.jpg) | 51494 → 18497 | 3 → 3 | 3 → 3 | 1669212 → 1739580 |
| bac_bo_phu · [trước](old_bac_bo_phu.jpg) · [sau](new_bac_bo_phu.jpg) | 80160 → 18490 | 2 → 2 | 3 → 3 | 2370052 → 2439896 |
| buu_dien_ha_noi · [trước](old_buu_dien_ha_noi.jpg) · [sau](new_buu_dien_ha_noi.jpg) | 41894 → 18496 | 2 → 2 | 3 → 3 | 932276 → 989732 |
| cam_tu_quan · [trước](old_cam_tu_quan.jpg) · [sau](new_cam_tu_quan.jpg) | 31063 → 18647 | 2 → 2 | 3 → 3 | 762668 → 831764 |
| cau_the_huc · [trước](old_cau_the_huc.jpg) · [sau](new_cau_the_huc.jpg) | 12024 → 12024 | 4 → 3 | 0 → 0 | 138212 → 138024 |
| dai_vua_le · [trước](old_dai_vua_le.jpg) · [sau](new_dai_vua_le.jpg) | 26544 → 18590 | 2 → 2 | 3 → 3 | 711948 → 776964 |
| den_ba_kieu · [trước](old_den_ba_kieu.jpg) · [sau](new_den_ba_kieu.jpg) | 37050 → 18380 | 2 → 2 | 3 → 3 | 1060456 → 1123792 |
| dinh_nam_huong · [trước](old_dinh_nam_huong.jpg) · [sau](new_dinh_nam_huong.jpg) | 37168 → 18372 | 2 → 2 | 3 → 3 | 1060084 → 1123060 |
| dong_kinh_nghia_thuc · [trước](old_dong_kinh_nghia_thuc.jpg) · [sau](new_dong_kinh_nghia_thuc.jpg) | 27218 → 18345 | 3 → 3 | 3 → 3 | 681512 → 739212 |
| mua_roi_thang_long · [trước](old_mua_roi_thang_long.jpg) · [sau](new_mua_roi_thang_long.jpg) | 43572 → 18498 | 2 → 2 | 3 → 3 | 1608388 → 1676492 |
| nha_bat_giac · [trước](old_nha_bat_giac.jpg) · [sau](new_nha_bat_giac.jpg) | 25500 → 16622 | 2 → 2 | 3 → 3 | 922208 → 983944 |
| nha_tho_lon · [trước](old_nha_tho_lon.jpg) · [sau](new_nha_tho_lon.jpg) | 48289 → 18303 | 2 → 2 | 3 → 3 | 1866076 → 1932092 |
| npc_tra_da_ba_tu · [trước](old_npc_tra_da_ba_tu.jpg) · [sau](new_npc_tra_da_ba_tu.jpg) | 11490 → 11326 | 4 → 3 | 3 → 3 | 616200 → 616828 |
| rap_cong_nhan · [trước](old_rap_cong_nhan.jpg) · [sau](new_rap_cong_nhan.jpg) | 28776 → 18496 | 2 → 2 | 3 → 3 | 826004 → 886756 |
| thap_but · [trước](old_thap_but.jpg) · [sau](new_thap_but.jpg) | 27084 → 18554 | 2 → 2 | 3 → 3 | 727568 → 794612 |
| trang_tien_plaza · [trước](old_trang_tien_plaza.jpg) · [sau](new_trang_tien_plaza.jpg) | 77056 → 19592 | 2 → 2 | 3 → 3 | 1551548 → 1624956 |
| trien_lam_trang_tien · [trước](old_trien_lam_trang_tien.jpg) · [sau](new_trien_lam_trang_tien.jpg) | 36340 → 18492 | 2 → 2 | 3 → 3 | 1025676 → 1086984 |

## Cách đọc số liệu

- Chạy `python scripts/audit-city-glbs.py` cho cảnh gần và thêm `--far` cho cảnh xa. Tổng 45 tệp lần lượt là 822.141 và 479.143 tam giác. Đây là tổng tài nguyên, không phải số tam giác của một khung hình.
- 17 tệp tăng từ 18.530.088 lên 19.504.688 byte. Cảnh Far dùng chung đỉnh và texture với cảnh gốc. Meshopt giản lược 15 lưới theo vị trí, pháp tuyến và UV, khóa các cực trị, giới hạn sai số tuyệt đối 0,39 m. Không dùng lưới này ở gần vì có thể mất gờ cửa và lan can.
- Cảnh xa quán trà bỏ kính trong suốt. Cầu Thê Húc dùng chung màu đỏ cho hai nhóm gỗ ở mọi khoảng cách. 16 tệp còn lại giữ nguyên hình học và vật liệu cảnh gần.
- Khi camera vượt bán kính nhỏ hơn giữa 120 m và bán kính nạp trừ 35 m, client chọn cảnh Far ở lần xét khoảng cách tiếp theo. Góc nhìn toàn thành phố cũng dùng Far. Nếu không có Far thì dùng cảnh gốc.
- Chrome chạy WebGPU trên trang `/lab/city?at=0,0` ở mức Trung. Công cụ REA mở Chrome riêng. Móc camera tạm trong bản build đặt máy ở độ cao 1,8 m so với chân công trình và hướng về mặt tiền. Độ phân giải tự điều chỉnh theo tải. Ảnh JPEG lấy từ canvas ban đêm, không ghép giao diện. Cây, biển và xe có thể che một phần mặt tiền. Ảnh so sánh cảnh gần, chưa đo FPS hay mức thay đổi khi chuyển cảnh ở xa.
