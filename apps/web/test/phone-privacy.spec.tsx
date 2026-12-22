// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/lib/api";
import {
  DEFAULT_WALLPAPER,
  PROFILE_VISIBILITY_TEXT,
  PhoneSettings,
} from "../src/components/play/PhoneSettings";

// Giữ ApiError thật để component nhận lỗi; mỗi đường dẫn API có mock riêng
const api = vi.hoisted(() => ({ privacy: vi.fn() }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<typeof import("../src/lib/api")>()),
  api: (...args: unknown[]) => api.privacy(...args),
}));

// Ghi đường dẫn thật: dùng lại hằng số thì thiếu tiền tố cũng không ai biết.
const PRIVACY = "v1/characters/me/privacy";
const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

async function mountSettings() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(createElement(PhoneSettings, {
    apps: [], onMove: vi.fn(), wallpaper: DEFAULT_WALLPAPER, onWallpaper: vi.fn(), level: 1, titles: [],
  })));
  const option = (label: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Ai được xem hồ sơ và vườn"] [role="radio"]')]
      .find((button) => button.textContent?.includes(label))!;
  const state = () =>
    [...host.querySelectorAll('[aria-label="Ai được xem hồ sơ và vườn"] [role="radio"]')].map((button) => ({
      checked: button.getAttribute("aria-checked"),
      disabled: (button as HTMLButtonElement).disabled,
      text: button.textContent,
    }));
  return { root, host, option, state };
}

beforeEach(() => {
  api.privacy.mockReset();
  api.privacy.mockResolvedValue({ profileVisibility: "PUBLIC" });
});

afterEach(() => vi.unstubAllGlobals());

describe("Cài đặt điện thoại: riêng tư hồ sơ và vườn (UPG-13b)", () => {
  // Chỉ xét nhóm riêng tư (đứng trước nhóm hình nền)
  const privacyHtml = (html: string) => {
    const start = html.indexOf('aria-label="Ai được xem hồ sơ và vườn"');
    return html.slice(start, html.indexOf('aria-label="Hình nền điện thoại"', start));
  };

  it("ba mức có nhãn và câu giải thích; chưa tải xong thì chưa chọn mức nào và chưa cho bấm", () => {
    const html = privacyHtml(renderToStaticMarkup(createElement(PhoneSettings, {
      apps: [], onMove: vi.fn(), wallpaper: DEFAULT_WALLPAPER, onWallpaper: vi.fn(), level: 1, titles: [],
    })));
    expect(html.split('role="radio"')).toHaveLength(4);
    expect(html.split('aria-checked="false"')).toHaveLength(4);
    expect(html.split('disabled=""')).toHaveLength(4);
    expect(html).not.toContain('aria-checked="true"');
    for (const { label, hint } of Object.values(PROFILE_VISIBILITY_TEXT)) {
      expect(html).toContain(label);
      expect(html).toContain(hint);
    }
    expect(html).toContain("Đang tải…");
  });

  it("đọc mức đã lưu khi mở Cài đặt và đánh dấu đúng mức", async () => {
    api.privacy.mockResolvedValue({ profileVisibility: "FRIENDS" });
    const { root, state } = await mountSettings();
    try {
      await flush();
      expect(api.privacy).toHaveBeenCalledExactlyOnceWith(PRIVACY);
      expect(state().map((option) => option.checked)).toEqual(["false", "true", "false"]);
      expect(state().every((option) => !option.disabled)).toBe(true);
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("chọn mức khác thì gửi PUT đúng mức; đang lưu thì bấm tiếp không gửi thêm", async () => {
    let finish: (value: { profileVisibility: string }) => void = () => undefined;
    api.privacy.mockImplementation((_path: unknown, init?: RequestInit) =>
      init?.method === "PUT" ? new Promise((resolve) => { finish = resolve; }) : Promise.resolve({ profileVisibility: "PUBLIC" }));
    const { root, option, state } = await mountSettings();
    try {
      await flush();
      await act(async () => option("Chỉ mình tôi").click());
      expect(state().map((option) => option.checked)).toEqual(["false", "false", "true"]);
      await act(async () => option("Bạn bè").click());
      expect(state().every((option) => option.disabled)).toBe(true);
      expect(api.privacy).toHaveBeenCalledTimes(2);
      const [path, init] = api.privacy.mock.calls[1]! as [string, RequestInit];
      expect(path).toBe(PRIVACY);
      expect(init.method).toBe("PUT");
      expect(JSON.parse(init.body as string)).toEqual({ profileVisibility: "PRIVATE" });
      await act(async () => finish({ profileVisibility: "PRIVATE" }));
      expect(state().map((option) => option.checked)).toEqual(["false", "false", "true"]);
      expect(state().some((option) => option.disabled)).toBe(false);
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("lưu thất bại thì về mức cũ và báo lỗi, không có nút Thử lại", async () => {
    api.privacy.mockImplementation((_path: unknown, init?: RequestInit) =>
      init?.method === "PUT"
        ? Promise.reject(new ApiError("Máy chủ đang bận", 500))
        : Promise.resolve({ profileVisibility: "PUBLIC" }));
    const { root, option, state, host } = await mountSettings();
    try {
      await flush();
      await act(async () => option("Bạn bè").click());
      await flush();
      expect(state().map((option) => option.checked)).toEqual(["true", "false", "false"]);
      expect(host.querySelector('[role="alert"]')?.textContent).toContain("Máy chủ đang bận");
      expect(host.textContent).not.toContain("Thử lại");
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("không tải được mức đã lưu thì báo lỗi kèm Thử lại; bấm thử lại tải lại được", async () => {
    api.privacy.mockRejectedValueOnce(new ApiError("Máy chủ đang bận", 500));
    const { root, state, host } = await mountSettings();
    try {
      await flush();
      expect(state().every((option) => option.disabled)).toBe(true);
      expect(host.querySelector('[role="alert"]')?.textContent).toContain("Thử lại");
      await act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === "Thử lại")!.click());
      await flush();
      expect(api.privacy).toHaveBeenCalledTimes(2);
      expect(state().map((option) => option.checked)).toEqual(["true", "false", "false"]);
      expect(host.querySelector('[role="alert"]')).toBeNull();
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("khách chưa đăng nhập chỉ thấy câu báo đăng nhập, không có danh sách chọn", async () => {
    api.privacy.mockRejectedValueOnce(new ApiError("Chưa đăng nhập", 401));
    const { root, host } = await mountSettings();
    try {
      await flush();
      expect(host.textContent).toContain("Đăng nhập để chọn ai được xem vườn của bạn.");
      expect(host.querySelector('[aria-label="Ai được xem hồ sơ và vườn"]')).toBeNull();
      expect(host.querySelector('[role="alert"]')).toBeNull();
    } finally {
      await act(async () => root.unmount());
    }
  });
});
