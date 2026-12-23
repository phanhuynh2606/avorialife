// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { JobStateEvent } from "@avoria/contracts";
import { POIS, STALL_RECIPES } from "@avoria/game-config";
import {
  JobNavigation,
  JobTracker,
  paperNavTarget,
} from "../src/components/JobPanel";

const job = vi.hoisted(() => ({ current: null as JobStateEvent | null }));
vi.mock("../src/lib/job-state", () => ({ useJobState: () => job.current }));

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const container = document.createElement("div");
document.body.append(container);
let root: ReturnType<typeof createRoot>;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.setSystemTime(0);
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const render = () => {
  root = createRoot(container);
  return act(async () => root.render(<JobTracker rt={null} />));
};
/** Ca 90 giây tính từ giờ server; `skew` = giờ server trừ giờ máy (dương: máy chạy chậm). */
const paper = (skew: number, serverNow?: number): JobStateEvent => ({
  today: { shifts: 0, xu: 0, tickets: 0 },
  ...(serverNow !== undefined && { serverNow }),
  session: {
    job: "paper",
    points: [],
    done: [],
    startedAt: skew,
    endsAt: skew + 90 * SECOND,
  },
});

it.each([
  ["máy chậm 5 phút", 5 * MINUTE],
  ["máy nhanh 10 phút", -10 * MINUTE],
])("đếm ngược theo giờ server khi %s", async (_label, skew) => {
  job.current = paper(skew, skew);
  await render();
  expect(container.textContent).toContain("1:30");
  await act(async () => {
    vi.advanceTimersByTime(30 * SECOND);
  });
  expect(container.textContent).toContain("1:00");
});

it("server cũ không gửi serverNow thì dùng giờ máy", async () => {
  job.current = paper(0);
  await render();
  expect(container.textContent).toContain("1:30");
});

it("thời gian món Phụ quán cũng theo giờ server", async () => {
  const skew = -10 * MINUTE;
  job.current = {
    today: { shifts: 0, xu: 0, tickets: 0 },
    serverNow: skew,
    session: {
      job: "stall",
      points: [],
      done: [],
      startedAt: skew,
      endsAt: skew + 90 * SECOND,
      stall: {
        orderCode: STALL_RECIPES[0]!.code,
        step: 0,
        completed: 0,
        mistakes: 0,
        orderStartedAt: skew,
        orderEndsAt: skew + 20 * SECOND,
        orderDurationMs: 20 * SECOND,
        targetOrders: 3,
      },
    },
  };
  await render();
  // Quầy 3D gắn vào body, ngoài container.
  expect(document.body.textContent).toContain(`${STALL_RECIPES[0]!.name} · 20s`);
});

it("ca Phát báo ghi tên điểm giao kế tiếp", async () => {
  const [first, second] = POIS;
  job.current = {
    today: { shifts: 0, xu: 0, tickets: 0 },
    session: {
      job: "paper",
      points: [first!.at, second!.at],
      done: [true, false],
      startedAt: 0,
      endsAt: 90 * SECOND,
    },
  };
  await render();
  expect(container.textContent).toContain(`Điểm giao kế tiếp: ${second!.name}`);
});

it("điểm giao không trùng POI thì không ghi tên", async () => {
  job.current = {
    today: { shifts: 0, xu: 0, tickets: 0 },
    session: {
      job: "paper",
      points: [{ x: -1234.5, y: 9876.5 }],
      done: [false],
      startedAt: 0,
      endsAt: 90 * SECOND,
    },
  };
  await render();
  expect(container.textContent).toContain("Phát báo: 0/1");
  expect(container.textContent).not.toContain("Điểm giao kế tiếp");
});

const paperRoute = (
  points: { x: number; y: number }[],
  done: boolean[],
): JobStateEvent => ({
  today: { shifts: 0, xu: 0, tickets: 0 },
  session: { job: "paper", points, done, startedAt: 0, endsAt: 90 * SECOND },
});

it("paperNavTarget trả mã POI của điểm giao kế tiếp", () => {
  const [first, second] = POIS;
  expect(
    paperNavTarget(paperRoute([first!.at, second!.at], [false, false]).session),
  ).toBe(first!.code);
  expect(
    paperNavTarget(paperRoute([first!.at, second!.at], [true, false]).session),
  ).toBe(second!.code);
});

it("giao hết, điểm không trùng POI hoặc ca khác Phát báo thì không có đích", () => {
  const [first] = POIS;
  expect(paperNavTarget(paperRoute([first!.at], [true]).session)).toBeNull();
  expect(
    paperNavTarget(paperRoute([{ x: -1234.5, y: 9876.5 }], [false]).session),
  ).toBeNull();
  const cleanup: JobStateEvent = {
    ...paperRoute([], []),
    session: {
      job: "cleanup",
      points: [first!.at],
      done: [false],
      startedAt: 0,
      endsAt: 1,
    },
  };
  expect(paperNavTarget(cleanup.session)).toBeNull();
  expect(paperNavTarget(null)).toBeNull();
});

it("ca Phát báo tự chỉ đường, chuyển điểm sau khi giao và chỉ bỏ đích của ca khi hết ca", async () => {
  const [first, second] = POIS;
  const setNavTarget = vi.fn();
  root = createRoot(container);
  const show = () =>
    act(async () => root.render(<JobNavigation setNavTarget={setNavTarget} />));
  job.current = paperRoute([first!.at, second!.at], [false, false]);
  await show();
  expect(setNavTarget).toHaveBeenCalledExactlyOnceWith(first!.code);
  job.current = paperRoute([first!.at, second!.at], [true, false]);
  await show();
  expect(setNavTarget).toHaveBeenLastCalledWith(second!.code);
  job.current = { today: { shifts: 1, xu: 0, tickets: 0 }, session: null };
  await show();
  const clear = setNavTarget.mock.lastCall![0] as (
    current: string | null,
  ) => string | null;
  expect(clear(second!.code)).toBeNull();
  expect(clear("nha_van_hoa")).toBe("nha_van_hoa");
});

it("ca Dọn rác và Phụ quán không đụng đích chỉ đường", async () => {
  const [first] = POIS;
  const setNavTarget = vi.fn();
  root = createRoot(container);
  job.current = {
    ...paperRoute([], []),
    session: { job: "stall", points: [], done: [], startedAt: 0, endsAt: 1 },
  };
  await act(async () =>
    root.render(<JobNavigation setNavTarget={setNavTarget} />),
  );
  job.current = {
    ...paperRoute([], []),
    session: {
      job: "cleanup",
      points: [first!.at],
      done: [false],
      startedAt: 0,
      endsAt: 1,
    },
  };
  await act(async () =>
    root.render(<JobNavigation setNavTarget={setNavTarget} />),
  );
  job.current = { today: { shifts: 0, xu: 0, tickets: 0 }, session: null };
  await act(async () =>
    root.render(<JobNavigation setNavTarget={setNavTarget} />),
  );
  expect(setNavTarget).not.toHaveBeenCalled();
});
