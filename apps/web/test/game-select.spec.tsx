// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameSelect } from "../src/components/GameSelect";

const options = [
  { value: 0, label: "Theo màn hình" },
  { value: 30, label: "30 FPS" },
  { value: 60, label: "60 FPS" },
];

describe("GameSelect", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const onChoose = vi.fn();

  function render(disabled = false) {
    function Fixture() {
      const [value, setValue] = useState(0);
      return (
        <form>
          <GameSelect
            label="Giới hạn FPS"
            name="fps"
            disabled={disabled}
            value={value}
            options={options}
            onValueChange={(next) => {
              setValue(next);
              onChoose(next);
            }}
          />
          <button type="button">Bên ngoài</button>
        </form>
      );
    }
    act(() => root.render(<Fixture />));
    return container.querySelector<HTMLButtonElement>('[role="combobox"]')!;
  }

  function press(trigger: HTMLElement, key: string) {
    act(() => {
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );
    });
  }

  function activeLabel(trigger: HTMLElement) {
    return document.getElementById(
      trigger.getAttribute("aria-activedescendant") ?? "",
    )?.textContent;
  }

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    onChoose.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("navigates with arrows and Home/End, then commits with Enter", () => {
    const trigger = render();
    trigger.focus();
    press(trigger, "ArrowDown");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(activeLabel(trigger)).toBe("Theo màn hình");
    press(trigger, "End");
    expect(activeLabel(trigger)).toBe("60 FPS");
    press(trigger, "ArrowUp");
    expect(activeLabel(trigger)).toBe("30 FPS");
    press(trigger, "Home");
    press(trigger, "ArrowDown");
    expect(activeLabel(trigger)).toBe("30 FPS");
    expect(onChoose).not.toHaveBeenCalled();
    press(trigger, "Enter");
    expect(onChoose).toHaveBeenCalledWith(30);
    expect(trigger.textContent).toBe("30 FPS");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
    expect(new FormData(container.querySelector("form")!).get("fps")).toBe(
      "30",
    );
  });

  it("dismisses with Escape or an outside press without committing", () => {
    const trigger = render();
    const closePanel = vi.fn();
    window.addEventListener("keydown", closePanel);
    try {
      act(() => trigger.click());
      press(trigger, "End");
      press(trigger, "Escape");
      expect(closePanel).not.toHaveBeenCalled();
      expect(container.querySelector('[role="listbox"]')).toBeNull();
      act(() => trigger.click());
      const outside = container.querySelector("button:last-child")!;
      act(() => {
        outside.dispatchEvent(
          new PointerEvent("pointerdown", { bubbles: true }),
        );
      });
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(onChoose).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", closePanel);
    }
  });

  it("commits a clicked option and keeps a disabled control closed", () => {
    const trigger = render();
    act(() => trigger.click());
    expect(container.querySelector('[aria-selected="true"]')?.textContent).toBe(
      "Theo màn hình",
    );
    const option = container.querySelector<HTMLElement>(
      '[role="option"]:last-child',
    )!;
    act(() => option.click());
    expect(onChoose).toHaveBeenCalledExactlyOnceWith(60);
    expect(container.querySelector('[role="listbox"]')).toBeNull();

    const disabled = render(true);
    act(() => disabled.click());
    expect(disabled.disabled).toBe(true);
    expect(disabled.getAttribute("aria-expanded")).toBe("false");
  });
});
