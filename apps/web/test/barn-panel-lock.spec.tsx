// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { LIVESTOCK_CONFIG } from "@avoria/game-config";
import { BarnPanel, type BarnView } from "../src/components/BarnPanel";
import { api } from "../src/lib/api";

vi.mock("../src/lib/api", () => ({
  api: vi.fn(),
  ApiError: class extends Error {},
  idempotentApi: vi.fn(),
}));
vi.mock("../src/lib/play-inventory", () => ({
  loadPlayBag: vi.fn(async () => []),
}));
vi.mock("@avoria/game-client/audio", () => ({ playSound: vi.fn() }));

const container = document.createElement("div");
document.body.append(container);
let root: ReturnType<typeof createRoot>;

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

/** Dựng bảng chuồng gà ở cấp cho trước; có pick thì chọn thẻ con giống hoặc nâng bậc trước. */
async function open(level: number, barns: BarnView[], pick?: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(api).mockResolvedValue(barns);
  container.replaceChildren();
  root = createRoot(container);
  await act(async () =>
    root.render(
      createElement(BarnPanel, {
        type: "CHICKEN",
        level,
        offset: 0,
        onClose() {},
        onChanged() {},
        onToast: vi.fn(),
      }),
    ),
  );
  await act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
  const card = [
    ...container.querySelectorAll<HTMLButtonElement>("button.gpn-card"),
  ].find((b) => b.querySelector(".gpn-card-name")?.textContent === pick);
  if (card) await act(async () => card.click());
  return [...container.querySelectorAll<HTMLButtonElement>("button.gpn-btn")];
}

const BUILT: BarnView = {
  type: "CHICKEN",
  tier: 1,
  capacity: 4,
  feedPortions: 0,
  troughCapacity: 8,
  animals: [],
};

it("khoá dựng chuồng dưới cấp mở và mở đúng cấp", async () => {
  const build = (buttons: HTMLButtonElement[]) =>
    buttons.find((b) => b.classList.contains("gpn-big"));

  const firstTier = LIVESTOCK_CONFIG.CHICKEN.tiers?.[0];
  if (!firstTier) throw new Error("Thiếu fixture: CHICKEN.tiers[0]");
  const { unlockLevel } = firstTier;

  const locked = build(await open(unlockLevel - 1, []));
  expect(locked?.disabled).toBe(true);
  expect(locked?.textContent).toBe("Cần Cấp 7");

  const opened = build(await open(unlockLevel, []));
  expect(opened?.disabled).toBe(false);
  expect(opened?.textContent).toContain("Dựng chuồng");
});

it("khoá mua con giống và nâng bậc khi chưa đủ cấp", async () => {
  const buy = (buttons: HTMLButtonElement[]) =>
    buttons.find((b) => /^(Mua ·|Cần Cấp)/.test(b.textContent ?? ""));
  const upgrade = (buttons: HTMLButtonElement[]) =>
    buttons.find((b) => /^(Nâng bậc|Cần Cấp)/.test(b.textContent ?? ""));

  const lockedBuy = buy(await open(6, [BUILT], "Gà"));
  expect(lockedBuy?.textContent).toBe("Cần Cấp 7");
  expect(lockedBuy?.disabled).toBe(true);
  const openedBuy = buy(await open(7, [BUILT], "Gà"));
  expect(openedBuy?.textContent).toMatch(/^Mua ·/);
  expect(openedBuy?.disabled).toBe(false);

  const lockedUpgrade = upgrade(await open(9, [BUILT], "Nâng bậc 2"));
  expect(lockedUpgrade?.textContent).toBe("Cần Cấp 10");
  expect(lockedUpgrade?.disabled).toBe(true);
  const openedUpgrade = upgrade(await open(10, [BUILT], "Nâng bậc 2"));
  expect(openedUpgrade?.textContent).toMatch(/^Nâng bậc ·/);
  expect(openedUpgrade?.disabled).toBe(false);
});
