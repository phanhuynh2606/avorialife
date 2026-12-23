// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import {
  NGOC_SON_PLAQUE,
  NGOC_SON_TEMPLE,
  NGOC_SON_TEMPLE_AT,
} from "@avoria/game-config";
import { createGameBridge } from "@avoria/game-client/bridge";
import { playSound } from "@avoria/game-client/audio";
import { CityPoiPrompt } from "../src/components/play/CityPoiPrompt";
import {
  NgocSonTemple,
  bellCooldownLeft,
} from "../src/components/play/NgocSonTemple";
import { ApiError, api, idempotentApi } from "../src/lib/api";

vi.mock("@avoria/game-client/audio", () => ({
  playSound: vi.fn(),
  playSfx: vi.fn(),
}));
vi.mock("../src/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/api")>()),
  api: vi.fn(),
  idempotentApi: vi.fn(),
}));

let root: ReturnType<typeof createRoot> | undefined;
const host = () => document.createElement("div");
let container: HTMLElement;
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
    b.textContent?.includes(label),
  )!;
const templeButtons = () =>
  [
    ...document.querySelectorAll<HTMLButtonElement>(
      ".poi-prompt-temple button",
    ),
  ].map((b) => b.textContent);
const text = () => document.body.textContent ?? "";
const dialog = () => document.querySelector('[role="dialog"]');

async function mount(node: React.ReactElement) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = host();
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(node));
}
const click = (el: Element | undefined) =>
  act(async () => (el as HTMLButtonElement).click());
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
const second = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
const seconds = async (count: number) => {
  for (let i = 0; i < count; i++) await second();
};
const status = (claimedToday: boolean, blessing: string | null) => ({
  claimedToday,
  dayKey: "2026-12-21",
  blessing,
});
const temple = (
  guest = false,
  changed = vi.fn().mockResolvedValue(undefined),
  toast = vi.fn(),
) => <NgocSonTemple guest={guest} onToast={toast} onChanged={changed} />;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("thỉnh chuông phát tiếng chuông, mờ nút và đếm ngược đủ 15 giây mới cho đánh lại", async () => {
  vi.useFakeTimers();
  const at = Date.now();
  expect(bellCooldownLeft(null, at)).toBe(0);
  expect(bellCooldownLeft(at, at)).toBe(NGOC_SON_TEMPLE.bellCooldownSeconds);
  // Timer bị giãn khi tab chạy nền: vẫn tính đúng theo mốc thời gian
  expect(bellCooldownLeft(at, at + 10_000)).toBe(5);
  expect(bellCooldownLeft(at, at + 14_001)).toBe(1);
  expect(bellCooldownLeft(at, at + 15_000)).toBe(0);
  vi.mocked(api).mockResolvedValue(status(false, null));
  await mount(temple());
  const bell = () => button("Thỉnh chuông");
  expect(bell().textContent).toBe("Thỉnh chuông");
  await click(bell());
  expect(playSound).toHaveBeenCalledExactlyOnceWith("temple_bell");
  expect(bell().disabled).toBe(true);
  expect(bell().textContent).toBe("Thỉnh chuông · còn 15 giây");
  await seconds(3);
  expect(bell().textContent).toBe("Thỉnh chuông · còn 12 giây");
  // Đang hồi chiêu thì bấm không phát thêm tiếng
  await click(bell());
  expect(playSound).toHaveBeenCalledTimes(1);
  await seconds(12);
  expect(bell().disabled).toBe(false);
  expect(bell().textContent).toBe("Thỉnh chuông");
  await click(bell());
  expect(playSound).toHaveBeenCalledTimes(2);
  expect(bell().textContent).toBe("Thỉnh chuông · còn 15 giây");
});

it("khách chỉ có đọc bia, vái lễ và thỉnh chuông; vái lễ báo tin, không gọi API", async () => {
  const toast = vi.fn();
  const changed = vi.fn();
  await mount(temple(true, changed, toast));
  expect(templeButtons()).toEqual([
    "Đọc bia · Đền Ngọc Sơn",
    "Vái lễ",
    "Thỉnh chuông",
  ]);
  expect(api).not.toHaveBeenCalled();
  await click(button("Vái lễ"));
  expect(toast).toHaveBeenCalledExactlyOnceWith("✓ Bạn kính cẩn vái lễ");
  expect(playSound).not.toHaveBeenCalled();
  expect(changed).not.toHaveBeenCalled();
  await click(button("Đọc bia"));
  expect(dialog()?.getAttribute("aria-label")).toBe("Bia Đền Ngọc Sơn");
  for (const line of NGOC_SON_PLAQUE) expect(text()).toContain(line);
  expect(text()).toContain("1865");
  // Đang mở bảng bia thì dải nút sân đền không còn dưới lớp phủ
  expect(document.querySelector(".poi-prompt-temple")).toBeNull();
  await click(button("Đóng"));
  expect(dialog()).toBeNull();
  expect(templeButtons()).toHaveLength(3);
});

it("xin lời chúc gọi API một lần, hiện câu và +10 Thể lực, rồi ghi nút đã nhận và xem lại được", async () => {
  const changed = vi.fn().mockResolvedValue(undefined);
  vi.mocked(api).mockResolvedValue(status(false, null));
  vi.mocked(idempotentApi).mockResolvedValue({
    blessing: "Cầu được ước thấy.",
    energy: 105,
    dayKey: "2026-12-21",
  });
  await mount(temple(false, changed));
  await flush();
  expect(api).toHaveBeenCalledWith("v1/city/temple/blessing");
  expect(templeButtons()).toEqual([
    "Đọc bia · Đền Ngọc Sơn",
    "Vái lễ",
    "Thỉnh chuông",
    "Xin lời chúc",
  ]);
  await click(button("Xin lời chúc"));
  expect(idempotentApi).toHaveBeenCalledExactlyOnceWith(
    "v1/city/temple/blessing/claim",
    { method: "POST" },
  );
  expect(dialog()?.getAttribute("aria-label")).toBe("Lời chúc hôm nay");
  expect(text()).toContain("“Cầu được ước thấy.”");
  expect(text()).toContain("Bạn nhận thêm 10 Thể lực.");
  expect(text()).toContain("Mỗi ngày xin được lời chúc 1 lần");
  expect(changed).toHaveBeenCalledTimes(1);
  expect(playSound).toHaveBeenCalledWith("ui_reward");
  await click(button("Cảm ơn"));
  expect(dialog()).toBeNull();
  expect(templeButtons()).toEqual([
    "Đọc bia · Đền Ngọc Sơn",
    "Vái lễ",
    "Thỉnh chuông",
    "Đã nhận lời chúc hôm nay",
  ]);
  // Bấm lại nút đã nhận chỉ xem lại câu, không gửi claim lần hai
  await click(button("Đã nhận lời chúc hôm nay"));
  expect(text()).toContain("“Cầu được ước thấy.”");
  expect(text()).toContain("Bạn đã nhận lời chúc này hôm nay.");
  expect(text()).not.toContain("Bạn nhận thêm");
  expect(idempotentApi).toHaveBeenCalledTimes(1);
});

it("tải lại trang sau khi đã nhận thì nút ghi đã nhận; nhận bị từ chối 409 thì hiện lại câu đã nhận", async () => {
  vi.mocked(api).mockResolvedValue(status(true, "Nước chảy đá mòn."));
  await mount(temple());
  await flush();
  expect(templeButtons()).toEqual([
    "Đọc bia · Đền Ngọc Sơn",
    "Vái lễ",
    "Thỉnh chuông",
    "Đã nhận lời chúc hôm nay",
  ]);
  expect(api).toHaveBeenCalledTimes(1);
  await act(async () => root!.unmount());
  container.remove();
  root = undefined;

  const toast = vi.fn();
  vi.mocked(api)
    .mockResolvedValueOnce(status(false, null))
    .mockResolvedValueOnce(status(true, "Nước chảy đá mòn."));
  vi.mocked(idempotentApi).mockRejectedValue(
    new ApiError("Bạn đã nhận lời chúc hôm nay.", 409),
  );
  await mount(temple(false, undefined, toast));
  await flush();
  await click(button("Xin lời chúc"));
  await flush();
  expect(text()).toContain("“Nước chảy đá mòn.”");
  expect(text()).toContain("Bạn đã nhận lời chúc này hôm nay.");
  expect(toast).not.toHaveBeenCalled();
  await click(button("Cảm ơn"));
  expect(templeButtons()).toEqual([
    "Đọc bia · Đền Ngọc Sơn",
    "Vái lễ",
    "Thỉnh chuông",
    "Đã nhận lời chúc hôm nay",
  ]);
  expect(idempotentApi).toHaveBeenCalledTimes(1);
});

it("lỗi khác (xa đền, mất mạng) thì báo lỗi cạnh nút và không mở bảng", async () => {
  const toast = vi.fn();
  vi.mocked(api).mockResolvedValue(status(false, null));
  vi.mocked(idempotentApi).mockRejectedValue(
    new ApiError(
      "Bạn cần đứng gần địa điểm này ngoài phố",
      400,
      [],
      "NOT_IN_RANGE",
    ),
  );
  await mount(temple(false, undefined, toast));
  await flush();
  await click(button("Xin lời chúc"));
  await flush();
  expect(toast).toHaveBeenCalledExactlyOnceWith(
    "Bạn cần đứng gần địa điểm này ngoài phố",
  );
  expect(dialog()).toBeNull();
  expect(button("Xin lời chúc").disabled).toBe(false);
});

it("prompt sân đền hiện khi đứng trong bán kính 12 m quanh tâm đền và ẩn khi bước ra ngoài", async () => {
  vi.mocked(api).mockResolvedValue(status(false, null));
  const bridge = createGameBridge();
  await mount(
    <CityPoiPrompt
      bridge={bridge}
      initialPos={NGOC_SON_TEMPLE_AT}
      hasVehicle={false}
      onOpenShipper={vi.fn()}
    />,
  );
  await flush();
  expect(document.querySelector(".poi-prompt-wrap")).not.toBeNull();
  expect(templeButtons()).toHaveLength(4);
  act(() =>
    bridge.emit({
      type: "cityMove",
      x: NGOC_SON_TEMPLE_AT.x + NGOC_SON_TEMPLE.radius - 0.5,
      y: NGOC_SON_TEMPLE_AT.y,
      heading: 0,
    }),
  );
  expect(templeButtons()).toHaveLength(4);
  act(() =>
    bridge.emit({
      type: "cityMove",
      x: NGOC_SON_TEMPLE_AT.x + NGOC_SON_TEMPLE.radius + 0.5,
      y: NGOC_SON_TEMPLE_AT.y,
      heading: 0,
    }),
  );
  expect(document.querySelector(".poi-prompt-temple")).toBeNull();
  act(() =>
    bridge.emit({
      type: "cityMove",
      x: NGOC_SON_TEMPLE_AT.x,
      y: NGOC_SON_TEMPLE_AT.y - 3,
      heading: 0,
    }),
  );
  expect(templeButtons()).toHaveLength(4);
});
