import { expect, it } from "vitest";
import { isMovementIme } from "./use-player-movement-keys";

const key = {
  key: "w",
  keyCode: 87,
  isComposing: false,
  altKey: false,
  metaKey: false,
  ctrlKey: false,
  defaultPrevented: false,
};

it("recognizes IME signals on mapped movement letters", () => {
  for (const signal of [
    { isComposing: true },
    { key: "Process" },
    { keyCode: 229 },
    { key: "ư" },
    { key: "Đ" },
    { key: "ấ" },
    { key: "a\u0301" },
  ]) {
    expect(isMovementIme("KeyW", { ...key, ...signal })).toBe(true);
  }
});

it("ignores regular input, other keys and shortcuts", () => {
  for (const value of ["w", "W", "z", "Dead", ""]) {
    expect(isMovementIme("KeyW", { ...key, key: value })).toBe(false);
  }
  for (const code of ["KeyQ", "ArrowUp", "Space", ""]) {
    expect(isMovementIme(code, { ...key, isComposing: true })).toBe(false);
  }
  for (const modifier of ["ctrlKey", "metaKey", "altKey", "defaultPrevented"]) {
    expect(isMovementIme("KeyD", { ...key, key: "đ", [modifier]: true })).toBe(
      false,
    );
  }
});
