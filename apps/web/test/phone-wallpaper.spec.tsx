// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createGameBridge } from "@avoria/game-client/bridge";
import { RAINBOW_TITLE } from "@avoria/game-config";
import { ApiRoutes } from "@avoria/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_APP, PhonePanel } from "../src/components/PhonePanel";
import {
  DEFAULT_WALLPAPER,
  PHONE_WALLPAPERS,
  PhoneSettings,
  isWallpaperUnlocked,
  wallpaperUnlockLabel,
  wallpaperUrl,
  type WallpaperEntry,
} from "../src/components/play/PhoneSettings";

// Mỗi đường dẫn API có mock riêng: Cài đặt còn đọc mức riêng tư (UPG-13b) ngoài danh hiệu
const api = vi.hoisted(() => ({ titles: vi.fn(), privacy: vi.fn() }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<typeof import("../src/lib/api")>()),
  api: (path: string, ...args: unknown[]) =>
    path === ApiRoutes.CHARACTERS.ME_PRIVACY ? api.privacy(path, ...args) : api.titles(path, ...args),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

beforeEach(() => {
  api.titles.mockReset();
  api.privacy.mockReset().mockResolvedValue({ profileVisibility: "PUBLIC" });
});

const entry = (id: string): WallpaperEntry => PHONE_WALLPAPERS.find((wallpaper) => wallpaper.id === id)!;
const renderSettings = (level: number, titles: readonly string[] | null, wallpaper = DEFAULT_WALLPAPER) =>
  renderToStaticMarkup(
    createElement(PhoneSettings, { apps: [], onMove: vi.fn(), wallpaper, onWallpaper: vi.fn(), level, titles }),
  );
// Chỉ xét nút trong nhóm hình nền (phía trên là nhóm riêng tư, nút của nhóm đó cũng bị vô hiệu khi chưa tải)
const lockedButtons = (html: string) =>
  html.slice(html.indexOf('aria-label="Hình nền điện thoại"')).split("<button").slice(1).filter((button) => button.includes('disabled=""'));

describe("Hình nền điện thoại mở khoá", () => {
  it("bốn hình nền gốc mở sẵn, ba hình mới khoá theo cấp hoặc danh hiệu", () => {
    expect(PHONE_WALLPAPERS.map(({ id }) => id)).toEqual([
      "ho-guom", "dong-lua", "pho-dem", "doi-chieu", "mua-pho", "trang-ram", "cau-vong",
    ]);
    expect(PHONE_WALLPAPERS.slice(0, 4).every((wallpaper) => isWallpaperUnlocked(wallpaper, { level: 1, titles: [] }))).toBe(true);
    expect(entry("mua-pho").unlock).toEqual({ level: 10 });
    expect(entry("trang-ram").unlock).toEqual({ level: 20 });
    expect(entry("cau-vong").unlock).toEqual({ title: RAINBOW_TITLE.code });
    expect(wallpaperUrl("cau-vong")).toBe("/images/phone/wallpaper-cau-vong.webp?v=20261221");
  });

  it("mở khi đủ cấp, kể cả khi chưa tải danh hiệu", () => {
    expect(isWallpaperUnlocked(entry("mua-pho"), { level: 9, titles: null })).toBe(false);
    expect(isWallpaperUnlocked(entry("mua-pho"), { level: 10, titles: null })).toBe(true);
    expect(isWallpaperUnlocked(entry("trang-ram"), { level: 19, titles: [RAINBOW_TITLE.code] })).toBe(false);
    expect(isWallpaperUnlocked(entry("trang-ram"), { level: 20, titles: [] })).toBe(true);
  });

  it("hình nền theo danh hiệu dùng mã danh hiệu thật của game-config", () => {
    expect(RAINBOW_TITLE).toEqual({ code: "rainbow_hunter", name: "Thợ săn cầu vồng" });
    expect(isWallpaperUnlocked(entry("cau-vong"), { level: 99, titles: [] })).toBe(false);
    expect(isWallpaperUnlocked(entry("cau-vong"), { level: 1, titles: [RAINBOW_TITLE.code] })).toBe(true);
    // Chưa tải xong danh hiệu thì chưa chặn, để hình nền đã lưu không nháy về mặc định
    expect(isWallpaperUnlocked(entry("cau-vong"), { level: 1, titles: null })).toBe(true);
  });

  it("ghi điều kiện cạnh ổ khoá và không cho chọn mục còn khoá", () => {
    expect(wallpaperUnlockLabel(entry("ho-guom"))).toBe("");
    expect(wallpaperUnlockLabel(entry("mua-pho"))).toBe("Cấp 10");
    expect(wallpaperUnlockLabel(entry("cau-vong"))).toBe("Danh hiệu Thợ săn cầu vồng");

    const html = renderSettings(12, []);
    expect(html).toContain('aria-label="Hình nền điện thoại"');
    expect(html).not.toContain("Cấp 10");
    const locked = lockedButtons(html);
    expect(locked).toHaveLength(2);
    expect(locked[0]).toContain("Trăng rằm");
    expect(locked[0]).toContain("Cấp 20");
    expect(locked[1]).toContain("Cầu vồng Hồ Gươm");
    expect(locked[1]).toContain("Danh hiệu Thợ săn cầu vồng");

    const owned = renderSettings(30, [RAINBOW_TITLE.code]);
    expect(lockedButtons(owned)).toHaveLength(0);
    expect(owned).not.toContain("Danh hiệu");
    expect(owned).toContain('aria-checked="true"');
  });
});

const phoneProps: ComponentProps<typeof PhonePanel> = {
  bridge: createGameBridge(),
  inCity: false,
  level: 1,
  targetCode: null,
  onTargetCodeChange: vi.fn(),
  onNotice: vi.fn(),
  onClose: vi.fn(),
  daily: null,
  apps: {
    [PHONE_APP.CRAB]: () => "Bảng giao hàng",
    [PHONE_APP.FARM]: "Các cây đã chín",
    [PHONE_APP.GARAGE]: "Xe của bạn",
    [PHONE_APP.GUILD]: "Danh bạ hợp tác xã",
    [PHONE_APP.WALLET]: "Lịch sử giao dịch",
    [PHONE_APP.TODAY]: "Danh sách hôm nay",
  },
};

async function mountPhone(saved: string, level: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.setItem("avoria.phone.wallpaper", saved);
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<PhonePanel {...phoneProps} level={level} />));
  const wallpaper = () => host.querySelector(".ph-screen")?.getAttribute("style") ?? "";
  return { root, wallpaper };
}

describe("Hình nền đã lưu không còn đủ điều kiện", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("về mặc định khi chưa đủ cấp, không cần đọc danh hiệu", async () => {
    const { root, wallpaper } = await mountPhone("trang-ram", 5);
    try {
      expect(wallpaper()).toContain("wallpaper-ho-guom.webp");
      expect(api.titles).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("giữ nguyên khi vẫn đủ cấp", async () => {
    const { root, wallpaper } = await mountPhone("trang-ram", 20);
    try {
      expect(wallpaper()).toContain("wallpaper-trang-ram.webp");
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("về mặc định khi người chơi không có danh hiệu", async () => {
    api.titles.mockResolvedValue({ titles: [{ code: RAINBOW_TITLE.code, name: RAINBOW_TITLE.name, owned: false }] });
    const { root, wallpaper } = await mountPhone("cau-vong", 30);
    try {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(api.titles).toHaveBeenCalledTimes(1);
      expect(wallpaper()).toContain("wallpaper-ho-guom.webp");
    } finally {
      await act(async () => root.unmount());
    }
  });
});
