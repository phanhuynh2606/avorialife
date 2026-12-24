// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import {
  DRIVING_EXAM_ACTION,
  DRIVING_EXAM_PHASE,
  DRIVING_THEORY_RESULT,
  type DrivingExamView,
} from "@avoria/contracts";
import { createGameBridge } from "@avoria/game-client/bridge";
import {
  DEFAULT_GAMEPLAY_CONFIG,
  DRIVING_CHECK_IN,
  DRIVING_GROUND,
  DRIVING_LEGACY,
  DRIVING_YARDS,
  DRIVING_LICENSE,
  DRIVING_STATIONS,
} from "@avoria/game-config";
import {
  DrivingExamHud,
  DrivingExamPanel,
} from "../src/components/play/DrivingExam";
import { useDrivingExam } from "../src/hooks/use-driving-exam";
import { api, idempotentApi } from "../src/lib/api";

vi.mock("../src/lib/api", () => ({ api: vi.fn(), idempotentApi: vi.fn() }));

it.each([
  [DRIVING_LEGACY.code, 1],
  [DRIVING_YARDS.A1.code, 0],
  [DRIVING_YARDS.B.code, 0],
] as const)(
  "leaves only the legacy yard automatically after abandoning in %s",
  async (room, count) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const bridge = createGameBridge();
    const leave = vi.fn();
    bridge.onEvent((event) => {
      if (event.type === "leaveInterior") leave();
    });
    const id = crypto.randomUUID();
    const license =
      room === DRIVING_YARDS.B.code ? DRIVING_LICENSE.B : DRIVING_LICENSE.A1;
    const attempt = {
      id,
      license,
      course: DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses[license],
      phase: DRIVING_EXAM_PHASE.FAILED,
      next: 0,
      deadlineAt: null,
      retryAt: null,
      result: null,
      questions: [],
    };
    vi.mocked(api).mockResolvedValueOnce(attempt);
    const changed = vi.fn();
    let run: ReturnType<typeof useDrivingExam>["run"];
    function Test() {
      run = useDrivingExam(
        false,
        true,
        room,
        true,
        false,
        false,
        bridge,
        changed,
      ).run;
      return null;
    }
    const root = createRoot(document.createElement("div"));
    try {
      await act(async () => root.render(<Test />));
      await act(async () => {
        await run({ action: DRIVING_EXAM_ACTION.ABANDON, attemptId: id });
      });
      expect(changed).toHaveBeenCalledOnce();
      expect(leave).toHaveBeenCalledTimes(count);
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

it("restores the return step after reloading a graded B yard", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const attempt = {
    id: crypto.randomUUID(), license: DRIVING_LICENSE.B,
    course: DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam.courses.B,
    phase: DRIVING_EXAM_PHASE.FAILED, next: 0, deadlineAt: null,
    retryAt: null, result: null, questions: [],
  };
  vi.mocked(api).mockResolvedValueOnce({
    attempts: [attempt], licenses: [], serverNow: new Date().toISOString(),
    offer: DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam,
  });
  const bridge = createGameBridge();
  const root = createRoot(document.createElement("div"));
  let state: ReturnType<typeof useDrivingExam>;
  function Test() {
    state = useDrivingExam(true, true, DRIVING_YARDS.B.code, true, false, false, bridge, vi.fn());
    return null;
  }
  try {
    await act(async () => root.render(<Test />));
    expect(state!.completed?.id).toBe(attempt.id);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each([
  [DRIVING_LICENSE.A1, DRIVING_THEORY_RESULT.PASSED, null],
  [DRIVING_LICENSE.B, DRIVING_THEORY_RESULT.PASSED, null],
  [DRIVING_LICENSE.A1, DRIVING_THEORY_RESULT.CRITICAL, "sai câu điểm liệt"],
  [DRIVING_LICENSE.B, DRIVING_THEORY_RESULT.SCORE, "chưa đủ điểm sàn"],
] as const)(
  "reopens the %s desk without another movement and shows %s on submit",
  async (license, result, reason) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const bridge = createGameBridge();
    const seat = vi.fn();
    bridge.onCommand((command) => {
      if (command.type === "drivingTheorySeat") seat(command.seat);
    });
    const offer = DEFAULT_GAMEPLAY_CONFIG.shipper.drivingExam;
    const attempt = {
      id: crypto.randomUUID(),
      license,
      phase: DRIVING_EXAM_PHASE.THEORY,
      next: 0,
      deadlineAt: null,
      retryAt: null,
      result: null,
      course: offer.courses[license],
      questions: [
        { text: "Câu thử", options: ["A", "B"], critical: true },
        {
          text: "Biển nào?",
          options: ["Một", "Hai"],
          critical: false,
          image: "/driving-exam/signs/q0314.webp",
        },
      ],
    };
    let current: DrivingExamView | undefined;
    vi.mocked(idempotentApi).mockImplementation(async () => {
      current = attempt;
      return current;
    });
    vi.mocked(api).mockImplementation(async (_, init) => {
      if (init?.method === "POST") {
        current = {
          ...attempt,
          phase: reason ? DRIVING_EXAM_PHASE.FAILED : DRIVING_EXAM_PHASE.SAFETY,
          result,
          retryAt: reason ? new Date(Date.now() + 60000).toISOString() : null,
          questions: [],
        };
        return current;
      }
      return {
        attempts: current ? [current] : [],
        licenses: [],
        offer,
        serverNow: new Date().toISOString(),
      };
    });
    const changed = vi.fn();
    function Test() {
      const [open, setOpen] = useState(false);
      const exam = useDrivingExam(
        true,
        true,
        DRIVING_GROUND.code,
        true,
        open,
        open,
        bridge,
        changed,
      );
      return open ? (
        <DrivingExamPanel exam={exam} inGround onClose={() => setOpen(false)} />
      ) : exam.active ? (
        <DrivingExamHud
          exam={exam}
          attempt={exam.active}
          inGround
          onEnter={vi.fn()}
          onAbandon={vi.fn()}
          onTheory={() => setOpen(true)}
        />
      ) : (
        <button disabled={!exam.stations.checkIn} onClick={() => setOpen(true)}>
          Check-in
        </button>
      );
    }
    const root = createRoot(
      document.body.appendChild(document.createElement("div")),
    );
    try {
      await act(async () => root.render(<Test />));
      act(() =>
        bridge.emit({ type: "cityMove", ...DRIVING_CHECK_IN, heading: 0 }),
      );
      await act(async () => document.querySelector("button")!.click());
      const section = Array.from(document.querySelectorAll("section")).find(
        (item) =>
          item
            .querySelector(":scope > h3")
            ?.textContent?.includes(`Bằng ${license} ·`),
      );
      act(() => section!.querySelector("button")!.click());
      await act(async () =>
        document
          .querySelector<HTMLButtonElement>(
            '[role="alertdialog"] [data-role="default"]',
          )!
          .click(),
      );
      expect(document.querySelector(".lg-sheet")).toBeNull();
      expect(document.querySelector("aside")?.textContent).toContain(
        "Ngồi vào bàn thi",
      );
      const marks = vi.fn();
      const unsubscribe = bridge.onCommand(command => marks(command));
      expect(marks).toHaveBeenCalledWith(expect.objectContaining({
        type: "drivingCourse", theoryX: DRIVING_STATIONS[license].theory.x,
      }));
      marks.mockClear();
      const wrong =
        license === DRIVING_LICENSE.A1 ? DRIVING_LICENSE.B : DRIVING_LICENSE.A1;
      const sit = () =>
        document.querySelector<HTMLButtonElement>("aside button")!;
      act(() =>
        bridge.emit({
          type: "cityMove",
          ...DRIVING_STATIONS[wrong].theory,
          heading: 0,
        }),
      );
      expect(sit().disabled).toBe(true);
      const { x, y } = DRIVING_STATIONS[license].theory;
      act(() => bridge.emit({ type: "cityMove", x, y: y + 0.47, heading: 0 }));
      act(() => bridge.emit({ type: "cityMove", x, y: y + 0.47, heading: 0 }));
      expect(marks).not.toHaveBeenCalledWith(expect.objectContaining({ type: "drivingCourse" }));
      unsubscribe();
      await act(async () => sit().click());
      expect(seat).toHaveBeenLastCalledWith({ x, z: y, yaw: Math.PI });
      await act(async () =>
        document
          .querySelector<HTMLButtonElement>('[aria-label="Đóng"]')!
          .click(),
      );
      expect(seat).toHaveBeenLastCalledWith(undefined);
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE" }));
      });
      expect(seat).toHaveBeenLastCalledWith({ x, z: y, yaw: Math.PI });
      expect(document.querySelector("dialog[open] time")?.textContent).toMatch(/\d+:\d+/);
      const submit = document.querySelector<HTMLButtonElement>(
        'button[type="submit"]',
      )!;
      expect(submit.disabled).toBe(true);
      act(() =>
        document
          .querySelectorAll<HTMLInputElement>('input[type="radio"]')[1]!
          .click(),
      );
      expect(submit.disabled).toBe(true);
      const jump = (n: number) =>
        act(() =>
          document
            .querySelector<HTMLButtonElement>(`[aria-label^="Câu ${n},"]`)!
            .click(),
        );
      jump(2);
      const image = document.querySelector<HTMLImageElement>("fieldset img")!;
      expect(image.getAttribute("src")).toBe(attempt.questions[1]!.image);
      act(() => image.click());
      expect(image.parentElement?.getAttribute("aria-pressed")).toBe("true");
      act(() =>
        document
          .querySelector<HTMLInputElement>('input[type="radio"]')!
          .click(),
      );
      jump(1);
      expect(
        document.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1]!
          .checked,
      ).toBe(true);
      await act(async () => submit.click());
      const post = [...vi.mocked(api).mock.calls]
        .reverse()
        .find(([, init]) => init?.method === "POST");
      expect(JSON.parse(String(post?.[1]?.body))).toEqual({
        action: DRIVING_EXAM_ACTION.THEORY,
        attemptId: attempt.id,
        answers: [1, 0],
      });
      if (reason) {
        const sheet = document.querySelector(".lg-sheet")!;
        expect(sheet.textContent).toContain(`Chưa đạt lý thuyết · Bằng ${license}`);
        expect(sheet.textContent).toContain(reason);
        expect(sheet.textContent).toMatch(/Thi lại sau \d+ giây/);
        expect(sheet.textContent).toContain("Quầy check-in trong sảnh");
        await act(async () => sheet.querySelector<HTMLButtonElement>(".gpn-btn")!.click());
        expect(document.querySelector(".lg-sheet")).toBeNull();
      } else {
        expect(changed).toHaveBeenLastCalledWith(current);
        expect(document.querySelector("aside")?.textContent).toContain("Ra sân hạng");
      }
      expect(seat).toHaveBeenLastCalledWith(undefined);
    } finally {
      act(() => root.unmount());
      document.body.replaceChildren();
      vi.unstubAllGlobals();
    }
  },
);
