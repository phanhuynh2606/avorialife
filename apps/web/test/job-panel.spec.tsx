// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { JobStateEvent } from "@avoria/contracts";
import { POIS, STALL_RECIPES } from "@avoria/game-config";
import { JobTracker } from "../src/components/JobPanel";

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
  expect(container.textContent).toContain("Thời gian món · 20 giây");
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
