import { afterEach, expect, it, vi } from "vitest";
import { rememberOpsRead } from "../src/hooks/use-ops-announcements";

afterEach(() => vi.unstubAllGlobals());

it("lưu ID thông báo đã xem khi trình duyệt cho phép", () => {
  const setItem = vi.fn();
  vi.stubGlobal("localStorage", { setItem });
  rememberOpsRead(new Set(["first", "second"]));
  expect(setItem).toHaveBeenCalledExactlyOnceWith(
    "avoria.ops.read",
    '["first","second"]',
  );
});

it("không làm hỏng HUD khi trình duyệt chặn ghi localStorage", () => {
  vi.stubGlobal("localStorage", {
    setItem: () => {
      throw new Error("Storage blocked");
    },
  });
  expect(() => rememberOpsRead(["first"])).not.toThrow();
});
