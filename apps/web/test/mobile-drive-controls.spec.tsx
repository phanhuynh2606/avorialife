// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameBridge } from "@avoria/game-client/bridge";
import { DEFAULT_SETTINGS, type PlayerSettings } from "../src/lib/settings";
import { MobileDriveControls } from "../src/components/play/MobileDriveControls";
import { MobileWalkControls } from "../src/components/play/MobileWalkControls";

type Sent = { type: string } & Record<string, unknown>;
const sent: Sent[] = [];
let listeners = new Set<(event: Sent) => void>();
const bridge = {
  send: (command: Sent) => void sent.push(command),
  onEvent: (listener: (event: Sent) => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
} as unknown as GameBridge;

const container = document.createElement("div");
document.body.append(container);
let root: ReturnType<typeof createRoot> | undefined;

beforeEach(() => device(true));

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "vibrate");
  sent.length = 0;
  listeners = new Set();
});

/** Cho màn hình cảm ứng (coarse) hoặc chuột; maxTouchPoints để thử chế độ "on". */
function device(coarse: boolean, maxTouchPoints = 0) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: coarse && query.includes("coarse"),
    addEventListener() {},
    removeEventListener() {},
  }));
  Object.defineProperty(navigator, "maxTouchPoints", {
    value: maxTouchPoints,
    configurable: true,
  });
}

async function render(node: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  if (root) await act(async () => root?.unmount());
  container.replaceChildren();
  const next = createRoot(container);
  root = next;
  await act(async () => next.render(node));
}

const button = (label: string) => {
  const found = container.querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"]`,
  );
  if (!found) throw new Error(`Không thấy nút ${label}`);
  return found;
};
const drive = (
  props: Partial<Parameters<typeof MobileDriveControls>[0]> = {},
) =>
  createElement(MobileDriveControls, {
    bridge,
    mode: "buttons",
    leftHand: false,
    sens: 1,
    touchMode: "on",
    ...props,
  });
const prefs = (patch: Partial<PlayerSettings> = {}): PlayerSettings => ({
  ...DEFAULT_SETTINGS,
  touchControls: "on",
  ...patch,
});
/** Giả cấu trúc trang chơi: canvas 3D và HUD là con của main, walk surface chỉ nhận chạm vào canvas. */
const play = (patch: Partial<PlayerSettings> = {}, outdoors = true) =>
  createElement(
    "main",
    null,
    createElement("canvas", { "data-walk-surface": "" }),
    createElement(MobileWalkControls, {
      bridge,
      prefs: prefs(patch),
      outdoors,
    }),
  );
const emit = (event: Sent) =>
  act(async () => void [...listeners].forEach((listener) => listener(event)));
const pointer = (
  target: Element,
  type: string,
  x: number,
  y: number,
  id = 1,
  pointerType = "touch",
) =>
  act(async () => {
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: id,
        pointerType,
        clientX: x,
        clientY: y,
      }),
    );
  });
const of = <T extends string>(type: T) =>
  sent.filter(
    (command): command is Sent & { type: T } => command.type === type,
  );
const last = (type: string) =>
  sent.filter((command) => command.type === type).at(-1);

describe("MobileDriveControls", () => {
  it("giữ ga khi đổi góc và nhả hướng nhìn khi hủy chạm", async () => {
    await render(drive());
    await pointer(button("Ga"), "pointerdown", 0, 0);
    await emit({ type: "driverView", active: true });
    for (const [label, direction] of [["Nhìn trái", "left"], ["Nhìn sau", "rear"], ["Nhìn phải", "right"]] as const) {
      await pointer(button(label), "pointerdown", 0, 0, 2);
      expect(last("driverLook")).toMatchObject({ direction });
      await pointer(button(label), "pointercancel", 0, 0, 2);
      expect(last("driverLook")).toMatchObject({ direction: null });
    }
    await emit({ type: "driverView", active: false });
    expect(container.querySelector('[aria-label="Nhìn sau"]')).toBeNull();
    expect(last("drivePad")).toMatchObject({ throttle: 1 });
  });

  it("nút bấm: ga tiến, phanh lùi, mũi tên rẽ theo độ nhạy, nhả là về 0", async () => {
    await render(drive({ sens: 1.5 }));
    expect(
      [...container.querySelectorAll("button")].map((b) =>
        b.getAttribute("aria-label"),
      ),
    ).toEqual(["Rẽ trái", "Rẽ phải", "Còi xe", "Ga", "Phanh"]);

    await pointer(button("Ga"), "pointerdown", 0, 0);
    expect(last("drivePad")).toMatchObject({ throttle: 1, turn: 0 });
    await pointer(button("Ga"), "pointerup", 0, 0);
    expect(last("drivePad")).toMatchObject({ throttle: 0, turn: 0 });

    await pointer(button("Phanh"), "pointerdown", 0, 0);
    expect(last("drivePad")).toMatchObject({ throttle: -1, turn: 0 });
    await pointer(button("Phanh"), "pointercancel", 0, 0);
    expect(last("drivePad")).toMatchObject({ throttle: 0, turn: 0 });

    await pointer(button("Rẽ trái"), "pointerdown", 0, 0);
    expect(last("drivePad")).toMatchObject({ throttle: 0, turn: 1.5 });
    await pointer(button("Rẽ trái"), "pointerup", 0, 0);
    await pointer(button("Rẽ phải"), "pointerdown", 0, 0);
    expect(last("drivePad")).toMatchObject({ throttle: 0, turn: -1.5 });
  });

  it("giữ hai nút cùng lúc: trục giữ nguyên khi nhả từng nút", async () => {
    await render(drive());
    await pointer(button("Rẽ trái"), "pointerdown", 0, 0, 1);
    await pointer(button("Ga"), "pointerdown", 0, 0, 2);
    expect(last("drivePad")).toMatchObject({ throttle: 1, turn: 1 });
    await pointer(button("Rẽ trái"), "pointerup", 0, 0, 1);
    expect(last("drivePad")).toMatchObject({ throttle: 1, turn: 0 });
    await pointer(button("Phanh"), "pointerdown", 0, 0, 3);
    expect(last("drivePad")).toMatchObject({ throttle: -1, turn: 0 });
    await pointer(button("Phanh"), "pointerup", 0, 0, 3);
    await pointer(button("Ga"), "pointerup", 0, 0, 2);
    expect(last("drivePad")).toMatchObject({ throttle: 0, turn: 0 });
  });

  it("còi chỉ gửi honk, không đụng trục lái", async () => {
    await render(drive());
    await act(async () => button("Còi xe").click());
    // mount/mode đổi đều nhả trục về 0 trước, chỉ tính lệnh lái thật
    expect(
      sent.filter((c) => c.type !== "drivePad" || c.throttle || c.turn),
    ).toEqual([{ type: "honk" }]);
  });

  it("vô lăng: xoay theo chiều kim đồng hồ là rẽ phải, giới hạn 120°, nhả về giữa", async () => {
    await render(drive({ mode: "wheel" }));
    expect(
      [...container.querySelectorAll("button")].map((b) =>
        b.getAttribute("aria-label"),
      ),
    ).toEqual(["Còi xe", "Ga", "Phanh"]);
    const wheel = container.querySelector<HTMLElement>(
      '[aria-label="Vô lăng"]',
    )!;

    await pointer(wheel, "pointerdown", 0, -50);
    await pointer(wheel, "pointermove", 50, 0);
    expect(last("drivePad")).toMatchObject({ throttle: 0, turn: -0.75 });
    await pointer(wheel, "pointermove", 20, 60);
    await pointer(wheel, "pointermove", 0, 50);
    await pointer(wheel, "pointermove", -20, 60);
    expect(last("drivePad")).toMatchObject({ turn: -1 });
    expect(wheel.style.transform).toBe("rotate(120deg)");
    await pointer(wheel, "pointerup", 20, 60);
    expect(last("drivePad")).toMatchObject({ turn: 0 });
    expect(wheel.style.transform).toBe("");
  });

  it("joystick: không có nút Ga, kéo cho trục analog trong bán kính, nhả về 0", async () => {
    await render(drive({ mode: "joystick" }));
    expect(
      [...container.querySelectorAll("button")].map((b) =>
        b.getAttribute("aria-label"),
      ),
    ).toEqual(["Còi xe", "Phanh"]);
    const stick = container.querySelector<HTMLElement>(
      '[aria-label="Joystick"]',
    )!;

    await pointer(stick, "pointerdown", 0, 0);
    await pointer(stick, "pointermove", 0, -22);
    expect(last("drivePad")).toMatchObject({ throttle: 0.5 });
    await pointer(stick, "pointermove", 44, 0);
    expect(last("drivePad")).toMatchObject({ turn: -1 });
    await pointer(stick, "pointermove", 200, -200);
    // kéo chéo góc: núm dừng ở biên nên mỗi trục chỉ đạt ~70%
    expect(last("drivePad")).toMatchObject({
      throttle: expect.closeTo(0.707, 2),
      turn: expect.closeTo(-0.707, 2),
    });
    const [dx, dy] = (
      (stick.firstElementChild as HTMLElement).style.transform.match(
        /-?[\d.]+/g,
      ) ?? []
    ).map(Number);
    expect(Math.hypot(dx ?? NaN, dy ?? NaN)).toBeLessThanOrEqual(44.01);
    await pointer(stick, "pointerup", 200, -200);
    expect(last("drivePad")).toMatchObject({ throttle: 0, turn: 0 });
  });

  it("giữ phanh khi ngón thứ hai kéo cần lái và nhả khi hủy chạm", async () => {
    await render(drive({ mode: "joystick" }));
    const stick = container.querySelector<HTMLElement>(
      '[aria-label="Joystick"]',
    )!;
    await pointer(stick, "pointerdown", 0, -22, 1);
    await pointer(button("Phanh"), "pointerdown", 0, 0, 2);
    await pointer(stick, "pointermove", 0, -44, 1);
    expect(last("drivePad")).toMatchObject({ throttle: -1 });
    await pointer(button("Phanh"), "pointercancel", 0, 0, 2);
    expect(last("drivePad")).toMatchObject({ throttle: 0 });
    await pointer(stick, "pointermove", 0, -22, 1);
    expect(last("drivePad")).toMatchObject({ throttle: 0.5 });
  });

  it("rung khi bấm nếu bật rung, không rung khi tắt", async () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, "vibrate", {
      value: vibrate,
      configurable: true,
    });
    await render(drive({ haptic: false }));
    await pointer(button("Ga"), "pointerdown", 0, 0);
    await pointer(button("Ga"), "pointerup", 0, 0);
    await act(async () => button("Còi xe").click());
    expect(vibrate).not.toHaveBeenCalled();

    await render(drive({ haptic: true }));
    await pointer(button("Ga"), "pointerdown", 0, 0);
    await act(async () => button("Còi xe").click());
    expect(vibrate.mock.calls).toEqual([[12], [12]]);
  });

  it("cỡ, độ rõ, nâng cao và tay trái đưa vào biến CSS của cụm lái", async () => {
    const vars = () =>
      ["--mdc-scale", "--mdc-opacity", "--mdc-lift"].map((name) =>
        (container.firstElementChild as HTMLElement).style.getPropertyValue(
          name,
        ),
      );
    await render(drive({ btnSize: 0.8, btnOpacity: 0.5, btnHeight: 48 }));
    expect(vars()).toEqual(["0.8", "0.5", "48px"]);
    const rightHand = container.firstElementChild!.className;

    await render(drive({ btnSize: 1.25, btnHeight: 12, leftHand: true }));
    expect(vars()).toEqual(["1.25", "0.9", "12px"]);
    expect(container.firstElementChild!.className).not.toBe(rightHand);
    expect(container.firstElementChild!.children[0]!.className).toContain(
      "steer",
    );
  });

  it("ẩn cụm lái theo touchMode: tắt, tự động trên màn chuột", async () => {
    device(false);
    await render(drive({ touchMode: "off" }));
    expect(container.childElementCount).toBe(0);
    await render(drive({ touchMode: "auto" }));
    expect(container.childElementCount).toBe(0);
    await render(drive({ touchMode: "on" }));
    expect(container.childElementCount).toBe(0);
    device(false, 5);
    await render(drive({ touchMode: "on" }));
    expect(container.querySelector("button")).not.toBeNull();
  });

  it("nhả hết trục khi tháo cụm lái hoặc đổi kiểu lái giữa chừng", async () => {
    await render(drive());
    await pointer(button("Ga"), "pointerdown", 0, 0);
    await render(drive({ mode: "wheel" }));
    expect(last("drivePad")).toMatchObject({ throttle: 0, turn: 0 });

    await pointer(button("Phanh"), "pointerdown", 0, 0);
    await act(async () => root!.unmount());
    root = undefined;
    expect(last("drivePad")).toMatchObject({ throttle: 0, turn: 0 });
  });
});

describe("MobileWalkControls", () => {
  it("tắt cảm ứng hoặc trong nhà thì không có cụm lái", async () => {
    await render(play({ touchControls: "off" }));
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(container.querySelector("button")).toBeNull();
    await render(play({}, false));
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it("lên xe là đổi joystick đi bộ sang cụm lái, xuống xe là đổi lại", async () => {
    await render(play({ driveMode: "joystick" }));
    const canvas = container.querySelector("canvas")!;
    await pointer(canvas, "pointerdown", 100, 300);
    await pointer(canvas, "pointermove", 150, 300);
    expect(last("walkPad")).toMatchObject({ x: 1, z: 0 });
    const ring = container.querySelector('[aria-hidden="true"]')!;

    await emit({ type: "rideControls", riding: true });
    expect(container.querySelector('[aria-label="Drift"]')).toBeNull();
    await emit({ type: "rideControls", riding: true, car: true });
    await pointer(button("Drift"), "pointerdown", 100, 300);
    expect(last("drivePad")).toMatchObject({ drift: true });
    await pointer(button("Drift"), "pointercancel", 100, 300);
    expect(last("drivePad")).toMatchObject({ drift: false });
    expect(container.contains(ring)).toBe(false);
    expect(button("Phanh")).toBeTruthy();
    expect(
      container.querySelector<HTMLElement>('[aria-label="Joystick"]'),
    ).not.toBeNull();
    expect(last("walkPad")).toMatchObject({ x: 0, z: 0, running: false });
    const before = of("walkPad").length;
    await pointer(canvas, "pointerdown", 100, 300, 2);
    await pointer(canvas, "pointermove", 150, 300, 2);
    await pointer(canvas, "pointerup", 150, 300, 2);
    expect(of("walkPad")).toHaveLength(before);
    await emit({ type: "rideControls", riding: false });

    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it("chạm nửa trái hiện joystick tại điểm chạm, kéo cho hướng analog, chạy khi kéo hết cỡ", async () => {
    await render(play());
    const canvas = container.querySelector("canvas")!;
    const ring = container.querySelector<HTMLElement>('[aria-hidden="true"]')!;
    expect(ring.hidden).toBe(true);

    await pointer(canvas, "pointerdown", 100, 300);
    expect(ring.hidden).toBe(false);
    expect([ring.style.left, ring.style.top]).toEqual(["100px", "300px"]);
    await pointer(canvas, "pointermove", 103, 300);
    expect(of("walkPad").every((c) => c.x === 0 && c.z === 0)).toBe(true);

    await pointer(canvas, "pointermove", 130, 300);
    expect(last("walkPad")).toMatchObject({ x: 1, z: 0, running: false });
    expect((ring.firstElementChild as HTMLElement).style.transform).toBe(
      "translate(30px, 0px)",
    );
    await pointer(canvas, "pointermove", 120, 320);
    expect(last("walkPad")).toMatchObject({
      x: expect.closeTo(0.707, 2),
      z: expect.closeTo(0.707, 2),
      running: false,
    });
    await pointer(canvas, "pointermove", 250, 450);
    expect(last("walkPad")).toMatchObject({
      x: expect.closeTo(0.707, 2),
      running: true,
    });
    const [dx, dy] = (
      (ring.firstElementChild as HTMLElement).style.transform.match(
        /-?[\d.]+/g,
      ) ?? []
    ).map(Number);
    expect(dx).toBeCloseTo(33.94, 1);
    expect(dy).toBeCloseTo(33.94, 1);

    await pointer(canvas, "pointerup", 250, 450);
    expect(last("walkPad")).toMatchObject({ x: 0, z: 0, running: false });
    expect(ring.hidden).toBe(true);
  });

  it("nửa phải: kéo một ngón là xoay camera theo độ dời, không gửi đi bộ", async () => {
    await render(play());
    const canvas = container.querySelector("canvas")!;
    await pointer(canvas, "pointerdown", 700, 300);
    await pointer(canvas, "pointermove", 703, 300);
    expect(of("touchCamera")).toHaveLength(0);
    await pointer(canvas, "pointermove", 730, 320);
    expect(last("touchCamera")).toMatchObject({ dx: 27, dy: 20, zoom: 0 });
    await pointer(canvas, "pointermove", 740, 326);
    expect(last("touchCamera")).toMatchObject({ dx: 10, dy: 6, zoom: 0 });
    await pointer(canvas, "pointerup", 740, 326);
    expect(
      container.querySelector('[aria-hidden="true"]')!.hasAttribute("hidden"),
    ).toBe(true);
    expect(of("walkPad")).toHaveLength(0);
  });

  it("hai ngón nửa phải là chụm/tách để zoom, ngón thứ ba bị bỏ qua", async () => {
    await render(play());
    const canvas = container.querySelector("canvas")!;
    await pointer(canvas, "pointerdown", 700, 300, 1);
    await pointer(canvas, "pointerdown", 900, 300, 2);
    await pointer(canvas, "pointermove", 880, 300, 2);
    expect(last("touchCamera")).toMatchObject({ dx: 0, dy: 0, zoom: -20 });
    await pointer(canvas, "pointermove", 860, 310, 2);
    expect(last("touchCamera")).toMatchObject({
      dx: 0,
      dy: 0,
      zoom: expect.closeTo(-19.69, 2),
    });

    await pointer(canvas, "pointerdown", 800, 400, 3);
    await pointer(canvas, "pointermove", 850, 450, 3);
    expect(of("touchCamera")).toHaveLength(2);
    expect(of("walkPad")).toHaveLength(0);
  });

  it("đi bộ bằng ngón trái và xoay camera bằng ngón phải cùng lúc", async () => {
    await render(play());
    const canvas = container.querySelector("canvas")!;
    await pointer(canvas, "pointerdown", 100, 300, 1);
    await pointer(canvas, "pointermove", 130, 300, 1);
    await pointer(canvas, "pointerdown", 700, 300, 2);
    await pointer(canvas, "pointermove", 760, 300, 2);
    expect(last("walkPad")).toMatchObject({ x: 1, z: 0 });
    expect(last("touchCamera")).toMatchObject({ dx: 60, dy: 0, zoom: 0 });
    await pointer(canvas, "pointerup", 760, 300, 2);
    await pointer(canvas, "pointermove", 100, 300, 1);
    expect(last("walkPad")).toMatchObject({ x: 0, z: 0, running: false });
  });

  it("chạm giữ một chỗ 350ms gửi holdGround, kéo là huỷ", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await render(play());
    const canvas = container.querySelector("canvas")!;
    await pointer(canvas, "pointerdown", 100, 300, 1);
    await act(async () => void vi.advanceTimersByTime(349));
    expect(of("holdGround")).toHaveLength(0);
    await act(async () => void vi.advanceTimersByTime(1));
    expect(of("holdGround")).toEqual([{ type: "holdGround", pointerId: 1 }]);

    await pointer(canvas, "pointerup", 100, 300, 1);
    await pointer(canvas, "pointerdown", 700, 300, 2);
    await pointer(canvas, "pointermove", 710, 300, 2);
    await act(async () => void vi.advanceTimersByTime(500));
    expect(of("holdGround")).toHaveLength(1);
  });

  it("vuốt xong thì chặn click sinh ra tại điểm nhả", async () => {
    await render(play());
    const canvas = container.querySelector("canvas")!;
    const clicks: unknown[] = [];
    container
      .querySelector("main")!
      .addEventListener("click", (event) => clicks.push(event));
    const click = (x: number, y: number) =>
      act(async () => {
        canvas.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
          }),
        );
      });

    await click(700, 300);
    await pointer(canvas, "pointerdown", 700, 300);
    await pointer(canvas, "pointermove", 730, 300);
    await pointer(canvas, "pointerup", 730, 300);
    await click(732, 302);
    expect(clicks).toHaveLength(1);
    await pointer(canvas, "pointerdown", 700, 300);
    await pointer(canvas, "pointerup", 700, 300);
    await click(760, 300);
    expect(clicks).toHaveLength(2);
  });

  it("chuột và chạm ngoài canvas không điều khiển; đổi cỡ màn hình là đứng yên", async () => {
    await render(play());
    const canvas = container.querySelector("canvas")!;
    const ring = container.querySelector<HTMLElement>('[aria-hidden="true"]')!;
    await pointer(canvas, "pointerdown", 100, 300, 1, "mouse");
    await pointer(canvas, "pointermove", 160, 300, 1, "mouse");
    expect(ring.hidden).toBe(true);
    await pointer(container, "pointerdown", 100, 300, 2);
    expect(ring.hidden).toBe(true);
    expect(sent).toHaveLength(0);

    await pointer(canvas, "pointerdown", 100, 300, 3);
    await pointer(canvas, "pointermove", 160, 300, 3);
    expect(last("walkPad")).toMatchObject({ x: 1, z: 0 });
    await act(async () => void window.dispatchEvent(new Event("resize")));
    expect(last("walkPad")).toMatchObject({ x: 0, z: 0, running: false });
    expect(ring.hidden).toBe(true);
  });
});
