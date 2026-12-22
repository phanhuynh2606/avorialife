// @vitest-environment happy-dom
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ShipperPanel } from "../src/components/ShipperPanel";
import { WeeklyLeaderboard } from "../src/components/play/WeeklyLeaderboard";
import { api } from "../src/lib/api";

vi.mock("../src/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/api")>()),
  api: vi.fn(),
}));
vi.mock("@avoria/game-client/audio", () => ({
  playSound: vi.fn(),
  playSfx: vi.fn(),
}));

let root: ReturnType<typeof createRoot> | undefined;
const container = document.createElement("div");
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent === label,
  )!;
const text = () => container.textContent ?? "";

type Me = { rank: number; score: number } | null;
const board = (name: "farmer" | "arcade", me: Me = { rank: 23, score: 4 }) => ({
  board: name,
  weekStart: "2026-12-20T17:00:00.000Z",
  weekEnd: "2026-12-27T17:00:00.000Z",
  minScore: 1,
  entries: [
    { rank: 1, name: "Lan", score: 40 },
    { rank: 2, name: "Hùng", score: 35 },
  ],
  me,
});
const answer = (data: ReturnType<typeof board>) =>
  vi.mocked(api).mockResolvedValue(data);

function mount(element: ReactElement) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.append(container);
  root = createRoot(container);
  const render = (next: ReactElement) => act(async () => root!.render(next));
  return { render, done: () => render(element) };
}

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  root = undefined;
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("tab Nông dân trong app Crab gọi v1/leaderboards/farmer và hiện Top 10 với hạng của mình", async () => {
  answer(board("farmer"));
  const noop = vi.fn();
  const { done } = mount(
    <ShipperPanel
      board={null}
      clockOffset={0}
      offer={null}
      bag={[]}
      onOfferAnswered={noop}
      loadError=""
      inCity={false}
      level={10}
      onClose={noop}
      onRefresh={async () => undefined}
      onChanged={noop}
      onNavigate={noop}
      onToast={noop}
    />,
  );
  await done();
  const tabs = [
    ...container.querySelectorAll('[aria-label="Ứng dụng Crab"] button'),
  ].map((b) => b.textContent);
  expect(tabs).toEqual([
    "Đơn và ca",
    "Hồ sơ",
    "Vua Shipper",
    "Nông dân",
    "Cung Giải Trí",
  ]);
  await act(async () => button("Nông dân").click());
  expect(vi.mocked(api)).toHaveBeenLastCalledWith(
    "v1/leaderboards/farmer",
    expect.anything(),
  );
  expect(text()).toContain("Nông dân chăm chỉ");
  expect(text()).toMatch(
    /Từ 00:00 ngày 21[-/]12 đến 00:00 ngày 28[-/]12 theo giờ Việt Nam\./,
  );
  expect(text()).toContain("Hạng 1 · Lan");
  expect(text()).toContain("40 lần thu hoạch");
  expect(text()).toContain("Bạn đứng hạng 23 với 4 lần thu hoạch.");
  expect(text()).toContain(
    "Top 10 nhận huy hiệu trên bảng tên ngoài phố cả tuần sau",
  );
  answer(board("arcade"));
  await act(async () => button("Cung Giải Trí").click());
  expect(vi.mocked(api)).toHaveBeenLastCalledWith(
    "v1/leaderboards/arcade",
    expect.anything(),
  );
  expect(text()).toContain("Cao thủ Cung Giải Trí");
  expect(text()).toContain("40 ván thắng");
  await act(async () => button("Vua Shipper").click());
  expect(vi.mocked(api)).toHaveBeenLastCalledWith(
    "v1/shipper/leaderboard",
    expect.anything(),
  );
});

it("chưa có điểm thì báo chưa xếp hạng; tuần chưa có ai thì báo trống", async () => {
  answer(board("farmer", null));
  const { render, done } = mount(<WeeklyLeaderboard board="farmer" />);
  await done();
  expect(text()).toContain(
    "Bạn chưa xếp hạng: cần ít nhất 1 lần thu hoạch trong tuần.",
  );
  answer({ ...board("arcade", null), entries: [] });
  await render(<WeeklyLeaderboard board="arcade" />);
  expect(text()).toContain("Chưa có ai đạt điểm trong tuần này.");
});

it("lỗi tải thì báo và nút Tải lại gọi lại API", async () => {
  vi.mocked(api)
    .mockRejectedValueOnce(new Error("mạng"))
    .mockResolvedValue(board("farmer"));
  const { done } = mount(<WeeklyLeaderboard board="farmer" />);
  await done();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "Chưa tải được bảng xếp hạng.",
  );
  await act(async () => button("Tải lại").click());
  expect(vi.mocked(api)).toHaveBeenCalledTimes(2);
  expect(text()).toContain("Hạng 2 · Hùng");
  expect(container.querySelector('[role="alert"]')).toBeNull();
});
