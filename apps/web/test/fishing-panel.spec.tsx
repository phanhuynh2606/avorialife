// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { FISHING_RESULT } from "@avoria/contracts";
import { FISHING_CONFIG } from "@avoria/game-config";
import { createGameBridge, FISHING_PHASE } from "@avoria/game-client/bridge";
import { CityPoiSheet } from "../src/components/play/CityPoiSheet";
import { FishingPanel } from "../src/components/FishingPanel";
import { playSfx } from "@avoria/game-client/audio";
import { api, idempotentApi } from "../src/lib/api";

vi.mock("../src/lib/api", () => ({ api: vi.fn(), idempotentApi: vi.fn() }));
vi.mock("@avoria/game-client/audio", () => ({
  playSound: vi.fn(),
  playSfx: vi.fn(),
}));

const container = document.createElement("div");
document.body.append(container);
let root: ReturnType<typeof createRoot>;

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it.each(["release", "hold", "keyboard", "pointer"])(
  "respects release before hook confirmation: %s",
  async (action) => {
    const release = action === "release";
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const hook = Promise.withResolvers<unknown>();
    vi.mocked(api).mockResolvedValueOnce({
      bag: { items: [{ code: FISHING_CONFIG.bait.code, quantity: 1 }] },
    });
    vi.mocked(idempotentApi).mockResolvedValueOnce({
      castId: "cast",
      biteInMs: 500,
      reelWindowMs: 1500,
      bait: 0,
    });
    vi.mocked(api)
      .mockReturnValueOnce(hook.promise)
      .mockResolvedValueOnce({ result: FISHING_RESULT.SNAPPED });
    const refresh = vi.fn().mockResolvedValue(undefined);
    root = createRoot(container);
    await act(async () =>
      root.render(
        <FishingPanel
          bridge={createGameBridge()}
          poi={FISHING_CONFIG.poi}
          level={1} gold="0" gems={0}
          onServices={vi.fn()}
          onClose={vi.fn()}
          onChanged={refresh}
          onToast={vi.fn()}
        />,
      ),
    );
    const cast = container.querySelector("button.gpn-btn:not(.alt)")!;
    await act(async () => {
      if (cast instanceof HTMLButtonElement) cast.click();
    });
    const button = container.querySelector("[aria-keyshortcuts]")!;
    expect(refresh).toHaveBeenCalledOnce();
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(button.textContent).toBe("Giật cần");
    const press = (type: string) => {
      button.dispatchEvent(
        new KeyboardEvent(type, { key: " ", bubbles: true }),
      );
    };
    await act(async () => press("keydown"));
    if (action !== "hold") await act(async () => press("keyup"));
    if (action === "keyboard") await act(async () => press("keydown"));
    if (action === "pointer") {
      await act(async () => {
        button.dispatchEvent(
          new PointerEvent("pointerdown", { pointerId: 1, bubbles: true }),
        );
      });
    }
    await act(async () => hook.resolve({ result: FISHING_RESULT.HOOKED }));
    expect(button.textContent).toBe(release ? "Giữ để kéo" : "Đang kéo…");
    await act(async () => {
      vi.advanceTimersByTime(1800);
    });
    if (release) {
      expect(api).toHaveBeenCalledTimes(2);
    } else {
      expect(container.textContent).toContain("Dây đứt");
      expect(
        JSON.parse(String(vi.mocked(api).mock.calls[2]?.[1]?.body)),
      ).toMatchObject({
        castId: "cast",
        switchesMs: [0],
      });
    }
  },
);

it("charges only the local cast, cancels on blur and clears the 3D mode on exit", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const bridge = createGameBridge();
  const close = vi.fn();
  const commands = vi.fn();
  bridge.onCommand(commands);
  vi.mocked(api).mockResolvedValueOnce({
    bag: { items: [{ code: FISHING_CONFIG.bait.code, quantity: 2 }] },
  });
  vi.mocked(idempotentApi).mockResolvedValueOnce({
    castId: "test",
    biteInMs: 4000,
    reelWindowMs: 1500,
    bait: 1,
  });
  root = createRoot(container);
  const showEast = (level: number) =>
    act(async () =>
      root.render(
        <CityPoiSheet
          bridge={bridge}
          poi={FISHING_CONFIG.eastPoi}
          level={level}
          gold="0" gems={0} onBalancePatch={vi.fn()}
          onFoot
          side={[]}
          rt={null}
          vehicleState={{ active: null, vehicles: [] }}
          vehicleSelectionBlock={null}
          onVehicleState={vi.fn()}
          onOpenDrivingExam={vi.fn()}
          onOpenMinigame={vi.fn()}
          onOpenSide={vi.fn()}
          onTalkBaTu={vi.fn()}
          onClose={close}
          onChanged={async () => {}}
          onToast={vi.fn()}
        />,
      ),
    );
  await showEast(FISHING_CONFIG.unlockLevel - 1);
  expect(document.body.textContent).toContain(
    `Câu cá mở ở Cấp ${FISHING_CONFIG.unlockLevel}`,
  );
  expect(commands).not.toHaveBeenCalled();
  await showEast(FISHING_CONFIG.unlockLevel);
  const button = container.querySelector("button.gpn-btn:not(.alt)")!;
  const key = (type: string) =>
    act(async () => {
      button.dispatchEvent(
        new KeyboardEvent(type, { key: " ", bubbles: true }),
      );
    });
  await key("keydown");
  await act(async () => {
    vi.advanceTimersByTime(650);
  });
  expect(commands).toHaveBeenLastCalledWith({
    type: "fishing",
    view: expect.objectContaining({ power: expect.closeTo(0.54, 1) }),
  });
  await act(async () => {
    window.dispatchEvent(new Event("blur"));
  });
  await key("keyup");
  expect(api).toHaveBeenCalledTimes(1);
  await key("keydown");
  await act(async () => {
    vi.advanceTimersByTime(1600);
  });
  await key("keyup");
  expect(commands).toHaveBeenLastCalledWith({
    type: "fishing",
    view: expect.objectContaining({ power: 1, phase: FISHING_PHASE.WAITING }),
  });
  expect(idempotentApi).toHaveBeenLastCalledWith(
    expect.stringMatching(/fishing\/cast$/),
    { method: "POST" },
  );
  expect(container.textContent).not.toContain("Dịch vụ");
  const escape = () =>
    act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
  await escape();
  expect(container.querySelector('[role="alertdialog"]')).toBeTruthy();
  await escape();
  expect(container.querySelector('[role="alertdialog"]')).toBeNull();
  expect(close).not.toHaveBeenCalled();
  await act(async () =>
    container.querySelector<HTMLButtonElement>("header button")!.click(),
  );
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[data-role="destructive"]')!
      .click(),
  );
  expect(close).toHaveBeenCalledOnce();
  const cityKey = vi.fn();
  window.addEventListener("keydown", cityKey);
  const pressE = () =>
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { code: "KeyE", key: "e", bubbles: true }),
    );
  try {
    pressE();
    expect(cityKey).not.toHaveBeenCalled();
    await act(async () => root.render(null));
    pressE();
    expect(cityKey).toHaveBeenCalledOnce();
  } finally {
    window.removeEventListener("keydown", cityKey);
  }
  expect(commands).toHaveBeenLastCalledWith({ type: "fishing", view: null });
});
it("only shows the confirmed catch, keeps it while reading the log and clears it on retry", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const bridge = createGameBridge();
  const commands = vi.fn();
  bridge.onCommand(commands);
  const fish = {
    ...FISHING_CONFIG.rareDefault,
    weightKg: 2,
    rare: true,
    trophy: "Cỡ lớn",
  };
  const reel = Promise.withResolvers<unknown>();
  vi.mocked(api).mockResolvedValueOnce({
    bag: { items: [{ code: FISHING_CONFIG.bait.code, quantity: 2 }] },
  });
  vi.mocked(idempotentApi).mockResolvedValueOnce({
    castId: "test",
    biteInMs: 500,
    reelWindowMs: 1500,
    bait: 1,
  });
  vi.mocked(api)
    .mockResolvedValueOnce({ result: FISHING_RESULT.HOOKED })
    .mockReturnValueOnce(reel.promise)
    .mockResolvedValueOnce([{ ...fish, bestWeightKg: 2 }]);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <FishingPanel
        bridge={bridge}
        poi={FISHING_CONFIG.poi}
        level={1} gold="0" gems={0}
        onServices={vi.fn()}
        onClose={vi.fn()}
        onChanged={async () => {}}
        onToast={vi.fn()}
      />,
    ),
  );
  const click = async (text: string) =>
    act(async () =>
      Array.from(container.querySelectorAll("button"))
        .find((b) => b.textContent?.includes(text))!
        .click(),
    );
  const advance = async (ms: number) =>
    act(async () => {
      vi.advanceTimersByTime(ms);
    });
  await click("Quăng câu");
  await advance(500);
  const button = container.querySelector("[aria-keyshortcuts]")!;
  for (const [i, duration] of [1200, 800, 1200, 800, 1500].entries()) {
    await act(async () => {
      button.dispatchEvent(
        new KeyboardEvent(i % 2 ? "keyup" : "keydown", {
          key: " ",
          bubbles: true,
        }),
      );
    });
    await advance(duration);
  }
  expect(commands.mock.lastCall?.[0].view.phase).toBe(FISHING_PHASE.REELING);
  expect(commands.mock.lastCall?.[0].view.caught).toBeNull();
  await act(async () =>
    reel.resolve({
      result: FISHING_RESULT.CATCH,
      fish,
      xpGained: 20,
      personalBest: true,
    }),
  );
  expect(commands.mock.lastCall?.[0].view.caught).toMatchObject(fish);
  expect(container.textContent).toContain("Kỷ lục cá nhân mới");
  expect(playSfx).toHaveBeenCalledWith("rare_catch");
  await click("Sổ Cá");
  expect(
    document.querySelectorAll(`img[src$="${fish.code}.webp"]`),
  ).toHaveLength(2);
  await act(async () => {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  await click("Câu tiếp");
  expect(commands).toHaveBeenCalledOnce();
  expect(commands.mock.lastCall?.[0].view.caught).toBeNull();
  expect(container.textContent).toContain("Quăng câu");
  vi.mocked(api).mockResolvedValueOnce({
    bag: {
      items: [
        {
          ...fish,
          id: "rare",
          type: "MATERIAL",
          quantity: 1,
          isTradeable: false,
          sellPriceGold: String(fish.sellXu),
        },
      ],
    },
  });
  await click("Bán cá");
  const rare = Array.from(document.querySelectorAll("button")).find((button) =>
    button.textContent?.includes(fish.name),
  );
  expect(rare?.disabled).toBe(false);
});

it("bảng bán cá Ông Năm hiện đúng cấp và số Xu truyền vào rồi cập nhật số dư ngay khi bán", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fish = { ...FISHING_CONFIG.rareDefault, weightKg: 2, rare: true, trophy: "Cỡ lớn" };
  // Cả túi đồ của chòi câu và bảng bán cá đều đọc v1/inventory
  vi.mocked(api).mockResolvedValue({
    bag: {
      items: [
        {
          ...fish,
          id: "rare",
          type: "MATERIAL",
          quantity: 1,
          isTradeable: false,
          sellPriceGold: String(fish.sellXu),
        },
      ],
    },
  });
  vi.mocked(idempotentApi).mockResolvedValueOnce({});
  const onBalancePatch = vi.fn();
  root = createRoot(container);
  await act(async () =>
    root.render(
      <FishingPanel
        bridge={createGameBridge()}
        poi={FISHING_CONFIG.poi}
        level={12}
        gold="345000"
        gems={0}
        onBalancePatch={onBalancePatch}
        onServices={vi.fn()}
        onClose={vi.fn()}
        onChanged={async () => {}}
        onToast={vi.fn()}
      />,
    ),
  );
  const click = async (text: string) =>
    act(async () =>
      Array.from(document.querySelectorAll("button"))
        .find((b) => b.textContent?.trim() === text)!
        .click(),
    );
  await click("Bán cá");
  const wallet = container.querySelector(".gpn-wallet")!;
  expect(wallet.textContent).toContain("Cấp 12");
  expect(wallet.textContent).toContain(BigInt(345000).toLocaleString("vi-VN"));
  expect(wallet.textContent).not.toContain("—");
  await act(async () => {
    Array.from(document.querySelectorAll("button"))
      .find((button) => button.textContent?.includes(fish.name))!
      .click();
  });
  await click("Bán");
  expect(onBalancePatch).toHaveBeenCalledExactlyOnceWith(fish.sellXu, 0);
});
