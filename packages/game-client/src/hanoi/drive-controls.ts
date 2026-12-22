export const DRIVE_ACTIONS = {
  KeyW: "Tăng ga",
  KeyS: "Phanh / lùi",
  KeyA: "Rẽ trái",
  KeyD: "Rẽ phải",
  KeyV: "Đổi góc nhìn",
  KeyB: "Nhìn sau / xuống xe",
  KeyQ: "Nhìn trái",
  KeyE: "Nhìn phải",
  Space: "Phanh tay / Drift (ô tô)",
};

// Giữ C/R cho sân thử, G/H/M/O cho các phím tắt ngoài phố.
export const DRIVE_KEYS = [..."ABDEFIJKLNPQSTUVWXYZ"]
  .map((letter) => "Key" + letter)
  .concat("Space");
const storageKey = "avoria.driving";
export interface DrivePreferences {
  reduceMotion: boolean;
  deadZone: number;
  keys: Record<string, string>;
}
export const DEFAULT_DRIVING: DrivePreferences = {
  reduceMotion: false,
  deadZone: 0.1,
  keys: Object.fromEntries(
    Object.keys(DRIVE_ACTIONS).map((code) => [code, code]),
  ),
};

let current: DrivePreferences | undefined;
export function drivingPreferences(): DrivePreferences {
  if (typeof window === "undefined") return DEFAULT_DRIVING;
  if (current) return current;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    const keys = Object.keys(DRIVE_ACTIONS).map((code) => saved.keys?.[code]);
    current = {
      reduceMotion: saved.reduceMotion === true,
      deadZone:
        Number.isFinite(saved.deadZone) &&
        saved.deadZone >= 0 &&
        saved.deadZone <= 0.5
          ? saved.deadZone
          : DEFAULT_DRIVING.deadZone,
      keys:
        keys.every((key) => DRIVE_KEYS.includes(key)) &&
        new Set(keys).size === keys.length
          ? Object.fromEntries(
              Object.keys(DRIVE_ACTIONS).map((code, i) => [code, keys[i]]),
            )
          : DEFAULT_DRIVING.keys,
    };
  } catch {
    current = DEFAULT_DRIVING;
  }
  return current;
}

export function saveDrivingPreferences(next: DrivePreferences) {
  current = next;
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    /* Vẫn dùng được trong phiên khi trình duyệt chặn lưu. */
  }
}

export function bindDriveKey(
  keys: DrivePreferences["keys"],
  action: string,
  code: string,
) {
  const other = Object.keys(keys).find((name) => keys[name] === code);
  return { ...keys, ...(other && { [other]: keys[action]! }), [action]: code };
}

export function driveKey(code: string, keys = drivingPreferences().keys) {
  return (
    Object.keys(keys).find((action) => keys[action] === code) ??
    (Object.hasOwn(keys, code) ? "" : code)
  );
}

export function mapGamepad(
  pad: Pick<Gamepad, "axes" | "buttons">,
  deadZone: number,
) {
  const axis = (value = 0) =>
    Math.sign(value) *
    Math.max(0, Math.min(1, (Math.abs(value) - deadZone) / (1 - deadZone)));
  const brake = axis(pad.buttons[6]?.value);
  return {
    brake,
    turn: -axis(pad.axes[0]),
    throttle: axis(pad.buttons[7]?.value) - brake,
    view: !!pad.buttons[3]?.pressed,
    rear: !!pad.buttons[1]?.pressed,
    horn: !!pad.buttons[0]?.pressed,
  };
}

export function createDrivePadReader() {
  let previous: ReturnType<typeof mapGamepad> | undefined;
  return (enabled: boolean) => {
    let next;
    if (
      enabled &&
      document.hasFocus() &&
      !document.activeElement?.closest(
        "input,textarea,select,[contenteditable=true],[role=dialog]",
      )
    ) {
      try {
        const pad = navigator
          .getGamepads?.()
          .find((p) => p?.connected && p.mapping === "standard");
        if (pad) next = mapGamepad(pad, drivingPreferences().deadZone);
      } catch {
        /* Gamepad API có thể bị chặn bởi Permissions Policy. */
      }
    }
    const last = previous;
    previous = next;
    if (!next) return;
    return {
      ...next,
      view: next.view && !last?.view,
      horn: next.horn && !last?.horn,
    };
  };
}
