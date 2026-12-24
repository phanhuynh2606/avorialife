// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { VehiclePreview } from "../src/components/VehiclePreview";
import { FACTORY_PAINT, VEHICLES, paintPrice } from "@avoria/game-config";
import {
  VehiclePurchaseSheet,
  VehicleShop,
  type VehicleOrder,
} from "../src/components/VehiclePanel";
import { ApiError, idempotentApi } from "../src/lib/api";

vi.mock("../src/lib/api", () => ({
  idempotentApi: vi.fn(),
  ApiError: class extends Error {},
}));
vi.mock("@avoria/game-client/audio", () => ({ playSound: vi.fn() }));
vi.mock("../src/components/VehicleScene", () => ({
  default: ({
    kind,
    customization,
  }: {
    kind: string;
    customization: typeof FACTORY_PAINT;
  }) => <canvas data-kind={kind} data-rim={customization.rimStyle} />,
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
    `button[aria-haspopup="dialog"][aria-label="Xem 360° ${VEHICLES.ebike!.name}"]`,
  )!;
  expect(button.closest(".vh-pic")).toBeNull();
  expect(button.textContent).toBe("Xem 360°");
  await act(async () => button.click());
  const dialog = document.querySelector("dialog")!;
  expect(dialog.textContent).not.toContain("Kiểu mâm");
  expect(dialog.querySelector("img")?.src).toContain("/ebike.webp");
  expect(document.querySelectorAll("canvas")).toHaveLength(1);
  expect(dialog.querySelector("canvas")?.dataset.kind).toBe("ebike");
  await act(async () => dialog.close());
  expect(document.querySelector("canvas")).toBeNull();
  expect(idempotentApi).not.toHaveBeenCalled();
});

it("mức Thấp chỉ tải ảnh WebP", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.setItem("avoria.settings", JSON.stringify({ quality: "Thấp" }));
  try {
    root = createRoot(host);
    await act(async () =>
      root.render(<VehiclePreview kind="car" name={VEHICLES.car!.name} />),
    );
    await act(async () => host.querySelector("button")!.click());
    const dialog = document.querySelector("dialog")!;
    expect(dialog.querySelector("canvas")).toBeNull();
    expect(dialog.querySelector("img")?.src).toContain(
      "/images/vehicles/car.webp",
    );
  } finally {
    localStorage.removeItem("avoria.settings");
  }
});

it("xem thử kiểu mâm ô tô miễn phí trước khi áp dụng", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(host);
  const car = VEHICLES.car!;
  const owned = {
    kind: "car",
    fuelM: 0,
    chargeUntil: null,
    paintPrice: paintPrice(car),
  };
  await act(async () =>
    root.render(
      <VehiclePreview
        kind="car"
        name={car.name}
        owned={owned}
        onChanged={changed}
      />,
    ),
  );
  expect(host.querySelector("button")?.textContent).toBe("Xem 360° · Độ xe");
  await act(async () => host.querySelector("button")!.click());
  const dialog = document.querySelector("dialog")!;
  expect(dialog.querySelector("select")).toBeNull();
  const style = dialog.querySelector<HTMLButtonElement>(
    '[aria-label="Kiểu mâm · Offroad"]',
  )!;
  const apply = Array.from(dialog.querySelectorAll("button")).find((button) =>
    button.textContent?.endsWith("Xu"),
  )!;
  expect(apply.disabled).toBe(true);
  await act(async () => {
    expect(style.textContent).toBe("Offroad");
    style.click();
  });
  expect(dialog.querySelector("canvas")?.dataset.rim).toBe("4");
  expect(idempotentApi).not.toHaveBeenCalled();
  await act(async () => apply.click());
  expect(idempotentApi).toHaveBeenCalledWith("v1/city/vehicles/paint", {
    method: "POST",
    body: JSON.stringify({
      kind: "car",
      currency: "GOLD",
      customization: { ...FACTORY_PAINT, rimStyle: 4 },
    }),
  });
});

it("nâng theo giá server, ẩn nhóm vắng và chặn nhóm tối đa", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(host);
  const owned = {
    kind: "ebike",
    fuelM: 1000,
    chargeUntil: null,
    upgrades: { engine: 1, tires: 3 },
    upgradePrices: {
      engine: { GOLD: 321, requiredLevel: 30, locked: false },
      charge: { GOLD: 123, requiredLevel: 16, locked: false },
      tires: null,
      fuel: { GOLD: 500, requiredLevel: 45, locked: true },
    },
  };
  await act(async () =>
    root.render(
      <VehiclePreview
        kind="ebike"
        name="Xe điện"
        owned={owned}
        onChanged={changed}
      />,
    ),
  );
  await act(async () => host.querySelector("button")!.click());
  const dialog = document.querySelector("dialog")!;
  const click = (text: string) =>
    act(async () => {
      Array.from(dialog.querySelectorAll("button"))
        .find((btn) => btn.textContent?.startsWith(text))!
        .click();
    });
  expect(dialog.querySelector("progress")).toBeTruthy();
  expect(dialog.querySelector("select")).toBeNull();
  expect(dialog.querySelector("button strong")?.textContent).toContain(
    "km/h →",
  );
  expect(dialog.textContent).not.toContain("Phanh");
  expect(dialog.textContent).toContain("321 Xu");
  expect(dialog.querySelector("tbody")?.textContent).toContain("140%");
  await click("Pin");
  expect(dialog.textContent).toContain("Mở ở cấp 45 · 500 Xu");
  expect(dialog.querySelector("details button")).toBeNull();
  await click("Lốp bám");
  expect(dialog.textContent).toContain("Tối đa");
  expect(dialog.textContent).not.toContain("Nâng ·");
  await click("Sạc nhanh");
  expect(dialog.textContent).not.toContain(" KC");
  expect(idempotentApi).not.toHaveBeenCalled();
  vi.mocked(idempotentApi).mockRejectedValueOnce(
    new ApiError("Hãy hoàn thành chuyến Crab", 409),
  );
  await click("Nâng · 123 Xu");
  expect(dialog.querySelector('[role="status"]')?.textContent).toContain(
    "Crab",
  );
  await click("Động cơ");
  const result = {
    active: "ebike",
    vehicles: [{ ...owned, upgrades: { engine: 2, tires: 3 } }],
  };
  vi.mocked(idempotentApi).mockResolvedValueOnce(result);
  await click("Nâng · 321 Xu");
  expect(idempotentApi).toHaveBeenLastCalledWith("v1/city/vehicles/upgrade", {
    method: "POST",
    body: JSON.stringify({ kind: "ebike", group: "engine", currency: "GOLD" }),
  });
  expect(changed).toHaveBeenCalledWith(result);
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
