// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";

// Nạp module là đủ để phát hiện việc khởi tạo bản đồ trước khi canvas xuất hiện.
vi.mock("@avoria/game-config", () => {
  throw new Error("Phòng thử đồ không cần tải bản đồ Hà Nội");
});

it("opens the wardrobe module even when city configuration is unavailable", async () => {
  const { default: WardrobeLab } = await import("../src/app/lab/wardrobe/WardrobeLab");
  expect(WardrobeLab).toBeTypeOf("function");
});
