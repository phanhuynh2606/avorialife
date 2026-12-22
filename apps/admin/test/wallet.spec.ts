import { afterEach, expect, it, vi } from "vitest";
import { useAdminStore } from "../src/lib/admin-zustand-store";

afterEach(() => {
  vi.unstubAllGlobals();
  useAdminStore.setState({ pendingAdjustToken: null });
});

it("lấy số dư chính xác từ bước xem lại, không gửi lệnh xác nhận", async () => {
  const goldBefore = "9007199254740993";
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      data: { preview: { goldBefore }, confirmToken: "preview" },
    }),
  );
  vi.stubGlobal("fetch", fetch);
  const balance = await useAdminStore
    .getState()
    .prepareAdminAdjust("player", 100, "Bù lỗi");
  expect(balance).toBe(goldBefore);
  expect(fetch).toHaveBeenCalledOnce();
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({
    xu: 100,
    reason: "Bù lỗi",
  });
  expect(useAdminStore.getState().pendingAdjustToken).toBe("preview");
});

it("bỏ xác nhận cũ nếu thiếu số dư khi xem lại", async () => {
  useAdminStore.setState({ pendingAdjustToken: "old" });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        data: { preview: {}, confirmToken: "invalid" },
      }),
    ),
  );
  expect(
    await useAdminStore
      .getState()
      .prepareAdminAdjust("player", -100, "Thu hồi"),
  ).toBeNull();
  expect(useAdminStore.getState().pendingAdjustToken).toBeNull();
});
