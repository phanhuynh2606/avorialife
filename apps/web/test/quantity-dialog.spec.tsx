// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { DetailBar } from "../src/components/ui";

it("mở bàn phím số trên lớp modal và đóng mà không kích hoạt mua hàng", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const open = vi.spyOn(HTMLDialogElement.prototype, "showModal");
  const buy = vi.fn();
  const qty = vi.fn();
  const click = (selector: string) =>
    act(() => host.querySelector<HTMLButtonElement>(selector)!.click());
  try {
    act(() => {
      root.render(
        <DetailBar
          icon={null}
          name="Hạt giống"
          qty={1}
          maxQty={5}
          onQty={qty}
          actionLabel="Mua"
          onAction={buy}
        />,
      );
    });
    click(".gpn-qty-val");
    expect(open).toHaveBeenCalledOnce();
    click(".gpn-numpad-grid button:nth-child(9)");
    expect(qty).toHaveBeenCalledWith(5);
    click(".gpn-numpad .ok");
    expect(host.querySelector("dialog")).toBeNull();
    click(".gpn-qty-val");
    act(() => {
      host.querySelector("dialog")!.dispatchEvent(new Event("cancel"));
    });
    expect(host.querySelector("dialog")).toBeNull();
    expect(buy).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    host.remove();
    open.mockRestore();
    vi.unstubAllGlobals();
  }
});
