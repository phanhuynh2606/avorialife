# Review sau adac9b83 — gương ebike và FPS đêm

## Gương ebike

Bản NPC bỏ hai gương cùng phần cần phía trên tay lái, theo phương án review cho phép. Khóa một số tiết diện cần gương chưa giữ được bề mặt liên tục, nên không dùng kết quả đó.

Pipeline `scripts/build-npc-vehicles.mjs` cắt vùng gương trước khi simplify. Đỉnh tay lái không có gương đo ở 1,021 m; vùng phía trên 1,025 m chỉ thuộc gương/cần gương. Assert bounds sau build ngăn chi tiết phía trên vùng này trở lại. GLB còn **2.139 tam giác**, cộng người lái là **2.339**, dưới ngân sách 3.000. Node bánh và texture vẫn dùng được trong renderer; ảnh cận đã kiểm lại.

[Ảnh cận mới](ebike-rider.png) · [Gallery cập nhật](models-day.png) · [Log build](assets-build.txt).

## Ba cặp FPS Trung ban đêm

Chạy **AB / BA / AB trong một Chrome process**, mỗi lượt là một context mới, WebGPU trên NVIDIA Ampere. Cả sáu lượt chạy cùng worktree ở cổng 3002. Harness chỉ hoán đổi file `packages/game-client/dist/hanoi/HanoiAmbient.js` giữa module khối cũ tại `24cf5ea8` và module GLB hiện tại; khôi phục module hiện tại trong `finally`. Việc này tránh trộn các commit tối ưu cảnh mới đã xuất hiện ở checkout chính cổng 3000 vào baseline.

Giữ giờ 21:00, camera `(178.44, 5.5, 457.44)` nhìn `(203.52, 0.5, 511.92)`, viewport 1280 × 800, seed RNG 1209. **Khóa DPR thực tế 1,036445** trong cửa sổ đo để governor không thay độ phân giải giữa các lượt. Warm-up 25 giây, ổn định camera thêm 3 giây rồi lấy mẫu 12 giây. Xe vẫn di chuyển theo simulation. Assert đúng ba batch baseline, mười batch GLB và cùng DPR; kiểm lại DPR trong các mẫu lưu.

| Cặp | Thứ tự         | FPS trước | FPS sau | Chênh lệch |
| --- | -------------- | --------: | ------: | ---------: |
| 1   | before → after |    109,56 |  104,42 |     −4,69% |
| 2   | after → before |     84,37 |  101,06 |    +19,78% |
| 3   | before → after |     97,14 |  100,83 |     +3,80% |

Trung bình ± **độ lệch chuẩn mẫu**: trước **97,02 ± 12,60 FPS**, sau **102,10 ± 2,01 FPS**. Tỉ lệ giữa hai trung bình tăng **5,24%**. Trung bình chênh lệch từng cặp là **+6,30 ± 12,43 điểm phần trăm**. Không diễn giải mức tăng 19,78% của cặp 2 là lợi ích do GLB: baseline vẫn dao động lớn.

Không cặp nào giảm quá 5%; dữ liệu mới **không tái hiện** mức giảm 14,3% ban đầu. Vì không còn mức giảm trung bình >5%, điều kiện phải profile/sửa Bright hoặc cách chia draw calls không phát sinh. Renderer không có thay đổi trong commit review này.

Harness ghi thêm CPU timing qua các callback frame, bao gồm submit/driver nếu có; đây không phải GPU timestamp. CPU trước/sau từng cặp: **8,563/8,966 ms**, **9,876/9,103 ms**, **9,616/9,224 ms**. Không có pageerror trong sáu lượt.

[Tổng hợp thống kê](night-review-summary.json); sáu file `before/after-night-Trung-gpu-pair-1/2/3.json` giữ dữ liệu gốc, DPR, GPU, camera, CPU timing và actor count. Các số đo ban đầu trong README được giữ làm lịch sử; không dùng chúng làm kết luận nghiệm thu mới.

```powershell
$env:NPC_TOOLS = '<thu-muc-npm-prefix-co-playwright>'
node docs/handoff/city/npc-cars/measure.cjs night-review
```

## Kiểm chứng và giới hạn

- Pipeline build có assert ngân sách, bounds không còn gương, node bánh và đọc lại GLB xuất ra.
- Ảnh cận mới không còn gương/cần gương lơ lửng.
- Ba cặp đo và kiểm tra dữ liệu thống kê, DPR, đúng implementation đều qua.
- `node scripts/build-npc-vehicles.mjs <npm-prefix>`: pass toàn bộ assert, xuất ebike 2.139 tam giác; đọc lại GLB thành công.
- `pnpm exec vitest run packages/game-client/test/ambient-vehicles.spec.ts packages/game-client/test/hanoi-streaming.spec.ts packages/game-client/test/hanoi-geometry-build.spec.ts`: **18 test pass / 3 file**.
- `node --check` cho pipeline và harness: pass. Không chạy lại full build/typecheck vì không thay TypeScript runtime, schema hay package exports trong lượt review này.
- Chỉ sửa asset/pipeline/harness/changelog; không thay gameplay mechanic, không cần migration hoặc cập nhật Notion 27.

Chưa thử điện thoại thật/UHD 770. Ba cặp desktop không bảo đảm hiệu năng trên mọi thiết bị, và độ lệch baseline vẫn đáng kể.
