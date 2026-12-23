// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { FarmHelpQueue } from "@avoria/contracts";
import { FarmSocial } from "../src/components/FarmSocial";
import { FriendsPanel, type FriendsData } from "../src/components/FriendsPanel";
import { ApiError, api, idempotentApi } from "../src/lib/api";

vi.mock("../src/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/api")>()),
  api: vi.fn(),
  idempotentApi: vi.fn(),
}));
vi.mock("@avoria/game-client/audio", () => ({
  playSound: vi.fn(),
  playSfx: vi.fn(),
}));

let root: ReturnType<typeof createRoot> | undefined;
let container: HTMLElement | null = null;
const text = () => document.body.textContent ?? "";
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
    b.textContent?.includes(label),
  );
const buttons = () =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].map(
    (b) => b.textContent ?? "",
  );
const dialog = () =>
  document.querySelector<HTMLElement>('[role="alertdialog"]');
const click = (el: Element | undefined) =>
  act(async () => (el as HTMLButtonElement).click());
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
/** Xả chuỗi promise sau khi timer giả bấm (API giả trả lời qua nhiều lượt microtask). */
const drain = () =>
  act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  });

const at = "2026-12-20T10:00:00.000Z";
const thief = { id: "p1", username: "nam_trom", displayName: "Nam" };
const detail = { itemCode: "crop_potato", quantity: 1 };
const row = (
  id: string,
  kind: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  kind,
  actor: thief,
  at,
  detail,
  response: null,
  respondedAt: null,
  respond: null,
  ...extra,
});
const respond = {
  until: "2026-12-23T10:00:00.000Z",
  forgiveXp: 10,
  retaliateFineMultiplier: 2,
};
const pending = row("a1", "STEAL", { respond });
const forgiven = row("a2", "STEAL", { response: "FORGIVE", respondedAt: at });
const retaliated = row("a3", "STEAL", {
  response: "RETALIATE",
  respondedAt: at,
});
const expired = row("a4", "STEAL");
const caught = row("a5", "STEAL_CAUGHT", {
  detail: { fine: 210, retaliated: 2 },
});
const visit = row("a6", "VISIT", { detail: null });
const emptyQueue: FarmHelpQueue = { seconds: 8, friends: [] };
const friend = (
  n: number,
  tasks: FarmHelpQueue["friends"][number]["tasks"],
) => ({
  player: {
    id: `f${n}`,
    username: `ban${n}`,
    displayName: ["Lan", "Hùng", "Mai", "Dũng", " Hoa", "Khoa", "Nga"][
      n - 1
    ]!.trim(),
  },
  tasks,
});
const water: FarmHelpQueue["friends"][number]["tasks"][number] = {
  plotIndex: 2,
  action: "WATER",
  plantedAt: at,
};

async function mount(node: React.ReactElement) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(node));
}

it("tưới vườn Bà Tư theo nhiệm vụ khi chưa có bạn", async () => {
  const changed = vi.fn();
  vi.mocked(api).mockResolvedValueOnce({ xpGained: 0 });
  await mount(
    <FriendsPanel
      level={4}
      gardenTask={{ filter: "npc_ba_tu", progress: 2, target: 3 }}
      mockData={{ friends: { friends: [], incoming: [], outgoing: [] } }}
      onVisit={vi.fn()}
      onClose={vi.fn()}
      onChanged={changed}
    />,
  );
  await click(button("Tưới giúp vườn Bà Tư · 2/3"));
  expect(api).toHaveBeenCalledWith("v1/farms/npc_ba_tu/help", {
    method: "POST",
    body: JSON.stringify({ action: "WATER" }),
  });
  expect(changed).toHaveBeenCalledOnce();
});

/** API giả theo đường dẫn; `state` đổi được giữa các lần tải lại. */
function mockApi(state: { logs?: unknown[]; queue?: FarmHelpQueue }) {
  vi.mocked(api).mockImplementation(((path: string) => {
    if (path === "v1/farm-log") return Promise.resolve(state.logs ?? []);
    if (path === "v1/farm-help")
      return Promise.resolve(state.queue ?? emptyQueue);
    if (path === "v1/pets")
      return Promise.resolve({ pets: [], config: { species: {} } });
    if (path === "v1/blocks") return Promise.resolve([]);
    return Promise.reject(new Error(`Không ngờ gọi ${path}`));
  }) as typeof api);
}

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  container = null;
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("dòng trộm còn hạn có 2 nút; đã chọn hiện kết quả; quá hạn và dòng khác không có nút", async () => {
  mockApi({ logs: [pending, forgiven, retaliated, expired, caught, visit] });
  await mount(<FarmSocial onChanged={vi.fn()} />);
  await flush();
  expect(buttons().filter((t) => t === "Tha thứ (+10 EXP)")).toHaveLength(1);
  expect(buttons().filter((t) => t === "Trả đũa")).toHaveLength(1);
  expect(text()).toContain("Nam vặt trộm 1");
  expect(text()).toContain("Đã tha thứ");
  expect(text()).toContain("Đã trả đũa");
  expect(text()).toContain("nộp phạt 210 Xu (trả đũa ×2)");
  expect(text()).toContain("ghé thăm vườn");
  expect(text()).not.toContain("Giúp nhanh");
  expect(api).toHaveBeenCalledWith("v1/farm-help");
});

it("Tha thứ hỏi lại rồi mới gửi, báo +EXP và tải lại nhật ký", async () => {
  const state = { logs: [pending] as unknown[] };
  mockApi(state);
  vi.mocked(idempotentApi).mockResolvedValue({
    response: "FORGIVE",
    respondedAt: at,
    xpGained: 10,
  });
  const changed = vi.fn();
  await mount(<FarmSocial onChanged={changed} />);
  await flush();
  await click(button("Tha thứ (+10 EXP)"));
  expect(dialog()?.textContent).toContain("Tha thứ Nam?");
  expect(dialog()?.textContent).toContain(
    "Bạn nhận thêm 10 EXP và Nam nhận được thư báo",
  );
  expect(dialog()?.textContent).toContain("Chỉ chọn được 1 lần");
  expect(idempotentApi).not.toHaveBeenCalled();
  // "Thôi" đóng hộp thoại mà không gửi
  await click(
    [...dialog()!.querySelectorAll("button")].find(
      (b) => b.textContent === "Thôi",
    ),
  );
  expect(dialog()).toBeNull();
  expect(idempotentApi).not.toHaveBeenCalled();
  // Server đã ghi lựa chọn: lần tải lại sau thao tác trả về dòng đã chọn
  state.logs = [forgiven];
  await click(button("Tha thứ (+10 EXP)"));
  await click(
    [...dialog()!.querySelectorAll("button")].find(
      (b) => b.textContent === "Tha thứ",
    ),
  );
  await flush();
  expect(idempotentApi).toHaveBeenCalledExactlyOnceWith(
    "v1/farm-log/a1/respond",
    {
      method: "POST",
      body: JSON.stringify({ response: "FORGIVE" }),
    },
  );
  expect(text()).toContain("✓ Bạn đã tha thứ Nam · +10 EXP");
  expect(dialog()).toBeNull();
  expect(
    vi.mocked(api).mock.calls.filter(([path]) => path === "v1/farm-log"),
  ).toHaveLength(2);
  expect(changed).toHaveBeenCalled();
  expect(buttons().some((t) => t.includes("Tha thứ ("))).toBe(false);
});

it("Trả đũa gửi RETALIATE và báo thời hạn, hệ số phạt lấy từ server", async () => {
  mockApi({ logs: [pending] });
  vi.mocked(idempotentApi).mockResolvedValue({
    response: "RETALIATE",
    respondedAt: "2026-12-20T10:00:00.000Z",
    retaliateUntil: "2026-12-23T10:00:00.000Z",
  });
  await mount(<FarmSocial onChanged={vi.fn()} />);
  await flush();
  await click(button("Trả đũa"));
  expect(dialog()?.textContent).toContain("Trả đũa Nam?");
  expect(dialog()?.textContent).toContain(
    "Nếu Nam lại trộm vườn bạn mà bị chó canh bắt thì tiền phạt ×2",
  );
  await click(
    [...dialog()!.querySelectorAll("button")].find(
      (b) => b.textContent === "Trả đũa",
    ),
  );
  await flush();
  expect(idempotentApi).toHaveBeenCalledExactlyOnceWith(
    "v1/farm-log/a1/respond",
    {
      method: "POST",
      body: JSON.stringify({ response: "RETALIATE" }),
    },
  );
  expect(text()).toContain(
    "✓ Bạn đã trả đũa Nam: 3 ngày tới nếu Nam trộm vườn bạn mà bị chó canh bắt thì nộp phạt ×2",
  );
});

it("server từ chối (đã chọn, quá hạn) thì báo lỗi và nút biến mất sau khi tải lại", async () => {
  const state = { logs: [pending] as unknown[] };
  mockApi(state);
  vi.mocked(idempotentApi).mockImplementation(async () => {
    state.logs = [retaliated];
    throw new ApiError("Bạn đã chọn rồi", 409);
  });
  await mount(<FarmSocial onChanged={vi.fn()} />);
  await flush();
  await click(button("Tha thứ (+10 EXP)"));
  await click(
    [...dialog()!.querySelectorAll("button")].find(
      (b) => b.textContent === "Tha thứ",
    ),
  );
  await flush();
  expect(text()).toContain("Bạn đã chọn rồi");
  expect(text()).toContain("Đã trả đũa");
  expect(
    buttons().some((t) => t.includes("Tha thứ (") || t === "Trả đũa"),
  ).toBe(false);
  expect(text()).not.toContain("✓ Bạn đã");
});

it("Giúp nhanh chờ đủ số giây của server mới gọi API giúp với đúng ô và vụ", async () => {
  mockApi({
    queue: {
      seconds: 8,
      friends: [
        friend(1, [water, { plotIndex: 5, action: "CURE_BUG", plantedAt: at }]),
        friend(2, [{ plotIndex: 0, action: "WEED", plantedAt: at }]),
      ],
    },
  });
  vi.mocked(idempotentApi).mockResolvedValue({
    plotIndex: 2,
    action: "WATER",
    xpGained: 5,
    remainingEnergy: 40,
  });
  const changed = vi.fn();
  await mount(<FarmSocial onChanged={changed} />);
  await flush();
  expect(text()).toContain("Giúp nhanh");
  expect(text()).toContain("Còn 1 ô cần tưới, 1 ô có sâu");
  expect(text()).toContain("Còn 1 ô có cỏ");
  expect(buttons().filter((t) => t === "Giúp nhanh")).toHaveLength(2);
  vi.useFakeTimers();
  await click(button("Giúp nhanh"));
  expect(button("Đang giúp…")).toBeTruthy();
  expect(document.querySelector('[role="progressbar"]')).not.toBeNull();
  // Đang giúp một người thì không bấm giúp người khác
  expect(buttons().filter((t) => t === "Giúp nhanh")).toHaveLength(1);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(7999);
  });
  expect(idempotentApi).not.toHaveBeenCalled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  await drain();
  expect(idempotentApi).toHaveBeenCalledExactlyOnceWith("v1/farms/ban1/help", {
    method: "POST",
    body: JSON.stringify({ plotIndex: 2, action: "WATER", plantedAt: at }),
  });
  expect(text()).toContain("✓ Đã tưới nước giúp Lan · +5 EXP");
  expect(document.querySelector('[role="progressbar"]')).toBeNull();
  expect(changed).toHaveBeenCalled();
});

it("đóng bảng giữa chừng thì huỷ Giúp nhanh, không gọi API giúp", async () => {
  mockApi({ queue: { seconds: 8, friends: [friend(1, [water])] } });
  await mount(<FarmSocial onChanged={vi.fn()} />);
  await flush();
  vi.useFakeTimers();
  await click(button("Giúp nhanh"));
  await act(async () => root!.unmount());
  root = undefined;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(8000);
  });
  await drain();
  expect(idempotentApi).not.toHaveBeenCalled();
});

it("chưa có bạn cần giúp thì không hiện mục; quá 5 bạn thì hiện 5 bạn và báo số còn lại", async () => {
  mockApi({});
  await mount(<FarmSocial onChanged={vi.fn()} />);
  await flush();
  expect(text()).not.toContain("Giúp nhanh");
  await act(async () => root!.unmount());
  container!.remove();
  root = undefined;
  mockApi({
    queue: {
      seconds: 8,
      friends: [1, 2, 3, 4, 5, 6, 7].map((n) => friend(n, [water])),
    },
  });
  await mount(<FarmSocial onChanged={vi.fn()} />);
  await flush();
  expect(buttons().filter((t) => t === "Giúp nhanh")).toHaveLength(5);
  expect(text()).toContain("Còn 2 bạn khác cần giúp");
  expect(text()).not.toContain("Nga");
});

it("thẻ bạn hiện bậc Tai tiếng và màu theo bậc do server trả", async () => {
  const friends: FriendsData = {
    friends: [
      {
        id: "f1",
        username: "binh",
        displayName: "Bình",
        level: 20,
        notoriety: 0,
        notorietyTier: { index: 0, name: "Hiền lành" },
      },
      {
        id: "f2",
        username: "khanh",
        displayName: "Khánh",
        level: 20,
        notoriety: 16,
        notorietyTier: { index: 2, name: "Khét tiếng" },
      },
      { id: "f3", username: "cu", displayName: "Cúc", level: 20 },
    ],
    incoming: [],
    outgoing: [],
  };
  await mount(
    <FriendsPanel
      level={20}
      onClose={vi.fn()}
      onVisit={vi.fn()}
      onChanged={vi.fn()}
      mockData={{ friends }}
    />,
  );
  await flush();
  const badges = [...document.querySelectorAll("[data-tier]")].map((el) => [
    el.getAttribute("data-tier"),
    el.textContent,
    el.getAttribute("title"),
  ]);
  expect(badges).toEqual([
    ["0", "Hiền lành", "Tai tiếng: 0 điểm"],
    ["2", "Khét tiếng", "Tai tiếng: 16 điểm"],
  ]);
  expect(api).not.toHaveBeenCalled();
});
