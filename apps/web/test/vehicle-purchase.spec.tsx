// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { VEHICLES } from "@avoria/game-config";
import {
  VehiclePurchaseSheet,
  VehicleShop,
  type VehicleOrder,
} from "../src/components/VehiclePanel";
import { idempotentApi } from "../src/lib/api";

vi.mock("../src/lib/api", () => ({
  idempotentApi: vi.fn(),
  ApiError: class extends Error {},
}));
vi.mock("@avoria/game-client/audio", () => ({ playSound: vi.fn() }));
vi.mock("../src/components/VehicleScene", () => ({
  default: ({ kind }: { kind: string }) => <canvas data-kind={kind} />,
}));
vi.mock("../src/components/play/VehicleRadio", () => ({
  VehicleRadio: () => null,
}));

const host = document.createElement("div");
document.body.append(host);
const changed = vi.fn();
let root: ReturnType<typeof createRoot>;

function Shop() {
  const [order, setOrder] = useState<VehicleOrder>();
  return (
    <>
      <VehicleShop
        state={{ active: null, vehicles: [] }}
        shop={VEHICLES.ebike!.soldAt}
        level={40}
        onToast={vi.fn()}
        onRegistered={vi.fn()}
        onChanged={changed}
        selectionBlock={null}
        onPlatePurchase={setOrder}
        confirmPurchase={(_, __, ___, buy) => buy()}
      />
      {order && (
        <VehiclePurchaseSheet
          order={order}
          onChanged={changed}
          onClose={() => setOrder(undefined)}
        />
      )}
    </>
  );
}

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("chỉ dựng một khung 360° khi xem xe và gỡ khung khi đóng", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(host);
  await act(async () => root.render(<Shop />));
  expect(document.querySelector("canvas")).toBeNull();
  const button = host.querySelector<HTMLButtonElement>(
    'img[src$="/ebike.webp"] ~ button[aria-haspopup="dialog"]',
  )!;
  await act(async () => button.click());
  const dialog = document.querySelector("dialog")!;
  expect(dialog.querySelector("img")?.src).toContain("/ebike.webp");
  expect(document.querySelectorAll("canvas")).toHaveLength(1);
  expect(dialog.querySelector("canvas")?.dataset.kind).toBe("ebike");
  await act(async () => dialog.close());
  expect(document.querySelector("canvas")).toBeNull();
  expect(idempotentApi).not.toHaveBeenCalled();
});

it.each(["GOLD", "GEMS"])(
  "mua xe %s chỉ thanh toán khi bấm biển",
  async (currency) => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    root = createRoot(host);
    await act(async () => root.render(<Shop />));
    const card = host
      .querySelector('img[src$="/ebike.webp"]')!
      .closest(".vh-card")!;
    const open = () =>
      card
        .querySelector<HTMLButtonElement>(
          currency === "GOLD" ? ".vh-btn-xu" : ".vh-btn-gem",
        )!
        .click();
    const submit = () =>
      host
        .querySelector<HTMLButtonElement>('[role="dialog"] .gpn-btn:not(.alt)')!
        .click();
    await act(open);
    expect(host.querySelector('[role="dialog"]')?.textContent).toContain(
      "Bấm biển & mua xe",
    );
    await act(() =>
      host.querySelector<HTMLButtonElement>(".gpn-btn.alt")!.click(),
    );
    expect(idempotentApi).not.toHaveBeenCalled();
    await act(open);
    vi.mocked(idempotentApi).mockRejectedValueOnce(new Error("offline"));
    await act(submit);
    expect(host.querySelector('[role="alert"]')).toBeTruthy();
    expect(changed).not.toHaveBeenCalled();
    const result = {
      active: "ebike",
      vehicles: [{ kind: "ebike", plate: "29-MĐ1 000.42", fuelM: 3000 }],
    };
    vi.mocked(idempotentApi).mockResolvedValueOnce(result);
    await act(submit);
    await act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(host.querySelector('[role="status"]')).toBeTruthy();
    expect(host.querySelector<HTMLButtonElement>(".gpn-x")!.disabled).toBe(
      true,
    );
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(idempotentApi).toHaveBeenCalledTimes(2);
    expect(idempotentApi).toHaveBeenLastCalledWith("v1/city/vehicles/buy", {
      method: "POST",
      body: JSON.stringify({ kind: "ebike", currency }),
    });
    expect(changed).toHaveBeenCalledWith(result);
    expect(host.querySelector("details[open]")?.textContent).toContain(
      "29-MĐ1 000.42",
    );
  },
);
