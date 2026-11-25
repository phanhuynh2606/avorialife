import { it, expect } from "vitest";
import { HANOI_MAP } from "@avoria/game-config";
import { buildHanoiMeshes } from "../src/hanoi/HanoiGeometry";

// Dựng toàn bộ hình học bản đồ thật: bắt lỗi dữ liệu (nhà lấp 3 góc có mặt tiền…) mà chỉ hiện khi mở trang
it("dựng được toàn bộ hình học bản đồ Hà Nội", () => {
  const m = buildHanoiMeshes(HANOI_MAP);
  expect(m.buildings.getAttribute("position").count).toBeGreaterThan(0);
}, 120000);
