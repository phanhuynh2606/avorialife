// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { REST_CONFIG, TEA_GREETINGS, TEA_MENU } from "@avoria/game-config";
import { createGameBridge } from "@avoria/game-client/bridge";
import { CityPoiSheet } from "../src/components/play/CityPoiSheet";
import { ApiError, api, idempotentApi } from "../src/lib/api";

vi.mock("../src/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/api")>()),
  api: vi.fn(),
  idempotentApi: vi.fn(),
}));
vi.mock("@avoria/game-client/audio", () => ({ playSound: vi.fn(), playSfx: vi.fn() }));

let root: ReturnType<typeof createRoot> | undefined;
const container = document.createElement("div");
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
    b.textContent?.includes(label),
  )!;
const menu = () =>
  document.querySelector<HTMLElement>('[role="dialog"][aria-label="Menu Trà Đá Bà Tư"]');
const card = (code: string) => menu()!.querySelector<HTMLElement>(`[data-item="${code}"]`)!;
const order = (code: string) => card(code).querySelector<HTMLButtonElement>("button")!;

/** Dựng bảng dịch vụ của một POI; `show` đổi POI/số Xu trên cùng một root. */
function mount() {
  const toast = vi.fn();
  const close = vi.fn();
  const changed = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.append(container);
  root = createRoot(container);
  const props = {
    bridge: createGameBridge(), level: 10, gems: 0, onBalancePatch: vi.fn(), onFoot: true, side: [], rt: null,
    vehicleState: { active: null, vehicles: [] }, vehicleSelectionBlock: null, onVehicleState: vi.fn(),
    onOpenDrivingExam: vi.fn(), onOpenMinigame: vi.fn(), onOpenSide: vi.fn(), onTalkBaTu: vi.fn(),
    onChanged: changed, onToast: toast, onClose: close,
  };
  const show = (poiCode: string, xu: string | null) =>
    act(async () => root!.render(<CityPoiSheet {...props} poi={poiCode} gold={xu} />));
  return { toast, close, changed, show };
}
const click = (el: Element | undefined) =>
  act(async () => (el as HTMLButtonElement).click());
const later = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
  });

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("bấm Gọi món mở menu 3 món với tên, giá và hiệu quả lấy từ TEA_MENU", async () => {
  vi.mocked(api).mockResolvedValue([]);
  const m = mount();
  await m.show("tra_da_ba_tu", "200");
  expect(menu()).toBeNull();
  expect(button("Gọi món")?.textContent).toContain(`Gọi món (${REST_CONFIG.teaPriceXu}–${TEA_MENU.huong_duong.priceXu} Xu`);
  await click(button("Gọi món"));
  expect(menu()).not.toBeNull();
  for (const item of Object.values(TEA_MENU)) {
    expect(card(item.code).textContent).toContain(item.name);
    expect(order(item.code).textContent).toContain(`Gọi · ${item.priceXu} Xu`);
    expect(card(item.code).textContent).toContain(
      `Nghỉ ${REST_CONFIG.blockMinutes} phút, hồi Thể lực ×${REST_CONFIG.multiplier}`,
    );
    expect(card(item.code).textContent?.includes(`cộng ngay ${item.energy} Thể lực`)).toBe(
      item.energy > 0,
    );
    expect(order(item.code).disabled).toBe(false);
  }
  expect(menu()!.textContent).toContain(`cộng thêm ${REST_CONFIG.companionEnergy} Thể lực`);
  await click(menu()!.querySelector<HTMLButtonElement>(".gpn-x")!);
  expect(menu()).toBeNull();
  expect(button("Gọi món")).toBeTruthy();
});

it("món không đủ Xu thì mờ kèm số Xu còn thiếu; chưa có số dư thì không mờ món nào", async () => {
  vi.mocked(api).mockResolvedValue([]);
  const m = mount();
  await m.show("tra_da_ba_tu", "7");
  await click(button("Gọi món"));
  expect(order("tra_da").disabled).toBe(false);
  expect(order("tra_chanh").disabled).toBe(true);
  expect(order("huong_duong").disabled).toBe(true);
  expect(card("tra_chanh").textContent).toContain("Cần thêm 3 Xu");
  expect(card("huong_duong").textContent).toContain("Cần thêm 8 Xu");
  expect(card("tra_da").textContent).not.toContain("Cần thêm");
  await m.show("tra_da_ba_tu", null);
  expect(Object.values(TEA_MENU).every((item) => !order(item.code).disabled)).toBe(true);
});

it("gọi món gửi mã món, báo lời Bà Tư rồi tới phần thưởng và người ngồi cùng, rồi tải lại hồ sơ và đóng bảng", async () => {
  vi.useFakeTimers();
  vi.mocked(api).mockResolvedValue([]);
  vi.mocked(idempotentApi).mockResolvedValueOnce({
    restMinutesToday: 10,
    companion: { name: "Lan" },
  });
  const m = mount();
  await m.show("tra_da_ba_tu", "200");
  await click(button("Gọi món"));
  await click(order("tra_chanh"));
  expect(idempotentApi).toHaveBeenCalledExactlyOnceWith("v1/city/rest/start", {
    method: "POST",
    body: JSON.stringify({ poiCode: "tra_da_ba_tu", item: "tra_chanh" }),
  });
  expect(m.toast).toHaveBeenCalledTimes(1);
  const greeting = m.toast.mock.calls[0]![0] as string;
  expect(TEA_GREETINGS.filter((g) => greeting === `✓ Bà Tư: "${g}"`)).toHaveLength(1);
  expect(m.changed).toHaveBeenCalledTimes(1);
  expect(m.close).toHaveBeenCalledTimes(1);
  expect(menu()).toBeNull();
  // Phần thưởng là thông báo thứ hai, hiện sau khi lời chào đã đọc được
  await later(3000);
  expect(m.toast).toHaveBeenCalledTimes(2);
  expect(m.toast.mock.calls[1]![0]).toBe(
    `✓ Trà chanh +${TEA_MENU.tra_chanh.energy} Thể lực · Ngồi cùng Lan: +${REST_CONFIG.companionEnergy} Thể lực · đã nghỉ 10/${REST_CONFIG.maxMinutesPerDay} phút hôm nay`,
  );
});

it("không có người ngồi cùng thì thông báo không có dòng Ngồi cùng; Trà đá không ghi phần thưởng cộng ngay", async () => {
  vi.useFakeTimers();
  vi.mocked(api).mockResolvedValue([]);
  vi.mocked(idempotentApi).mockResolvedValue({ restMinutesToday: 60, companion: null });
  const m = mount();
  await m.show("tra_da_ba_tu", "200");
  await click(button("Gọi món"));
  await click(order("tra_da"));
  expect(idempotentApi).toHaveBeenLastCalledWith("v1/city/rest/start", {
    method: "POST",
    body: JSON.stringify({ poiCode: "tra_da_ba_tu", item: "tra_da" }),
  });
  await later(3000);
  const message = m.toast.mock.calls[1]![0] as string;
  expect(message).toBe(`✓ Trà đá · đã nghỉ 60/${REST_CONFIG.maxMinutesPerDay} phút hôm nay`);
  expect(message).not.toContain("Ngồi cùng");
});

it("server từ chối thì báo lỗi và giữ menu mở để chọn món khác", async () => {
  vi.mocked(api).mockResolvedValue([]);
  vi.mocked(idempotentApi).mockRejectedValue(new ApiError("Số dư Xu không đủ", 400));
  const m = mount();
  await m.show("tra_da_ba_tu", "200");
  await click(button("Gọi món"));
  await click(order("huong_duong"));
  expect(m.toast).toHaveBeenCalledExactlyOnceWith("Số dư Xu không đủ");
  expect(m.changed).not.toHaveBeenCalled();
  expect(m.close).not.toHaveBeenCalled();
  expect(menu()).not.toBeNull();
  expect(order("tra_da").disabled).toBe(false);
});

it("ghế đá Công Viên giữ nút nghỉ cũ và gửi không kèm món", async () => {
  vi.mocked(api).mockResolvedValue([]);
  vi.mocked(idempotentApi).mockResolvedValue({ restMinutesToday: 10, companion: null });
  const m = mount();
  await m.show("cong_vien", "200");
  expect(button("Ngồi ghế đá (Miễn phí · 10 phút ×2)")).toBeTruthy();
  expect(button("Gọi món")).toBeUndefined();
  await click(button("Ngồi ghế đá"));
  expect(idempotentApi).toHaveBeenCalledExactlyOnceWith("v1/city/rest/start", {
    method: "POST",
    body: JSON.stringify({ poiCode: "cong_vien" }),
  });
  expect(m.toast.mock.calls[0]![0]).toContain("✓ Bắt đầu nghỉ 10 phút");
});
