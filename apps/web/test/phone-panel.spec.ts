import { createElement, type ComponentProps, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createGameBridge } from "@avoria/game-client/bridge";
import { DAILY_QUEST_POOL } from "@avoria/game-config";
import { describe, expect, it, vi } from "vitest";
import {
  PHONE_APP,
  PhonePanel,
  type PhoneApp,
} from "../src/components/PhonePanel";
import { PhoneWallet } from "../src/components/play/PhoneWallet";
import { harvestHint } from "../src/components/play/PhoneToday";

const careerBoard = vi.hoisted(() => vi.fn((): { board?: object } => ({})));
vi.mock("../src/components/play/CareerCenter", () => ({ useCareerBoard: careerBoard }));

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useState: vi.fn(react.useState) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const props: ComponentProps<typeof PhonePanel> = {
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

function renderPhone(screen: PhoneApp | null = null, crabBadge = false, badges?: typeof props.badges) {
  return renderToStaticMarkup(
    createElement(PhonePanel, { ...props, initialApp: screen ?? undefined, crabBadge, badges }),
  );
}

describe("Điện thoại", () => {
  it("nhắc trước 15 phút theo giờ máy chủ, không báo cây chưa có lịch", () => {
    const now = Date.parse("2026-12-18T08:00:00Z");
    expect(harvestHint(false, null, now)).toBeUndefined();
    expect(harvestHint(false, "2026-12-18T08:15:01Z", now)).toBeUndefined();
    expect(harvestHint(false, "2026-12-18T08:15:00Z", now)).toBe("Còn 15 phút");
    expect(harvestHint(false, "2026-12-18T08:00:00Z", now)).toBe("Đến giờ thu hoạch");
    expect(harvestHint(true, null, now)).toBe("Đã chín");
  });
  it("hiện điểm dọn rác từ cấp 3 dù chưa đăng ký nghề", () => {
    careerBoard.mockReturnValueOnce({ board: {} }).mockReturnValueOnce({ board: {} });
    const jobs = (level: number) => renderToStaticMarkup(
      createElement(PhonePanel, { ...props, level, initialApp: PHONE_APP.CAREERS }),
    );
    expect(jobs(2)).not.toContain("Dọn rác");
    expect(jobs(3)).toContain("Dọn rác · Quảng Trường Bến Sen");
  });
  it("chỉ cho đổi thứ tự từ 15 ứng dụng, tính cả app Góp ý", () => {
    // Bạn bè và Hộp thư nằm ở dock: lưới có 10 app trang chủ, cộng 4 app dock là 14.
    const hudApps = { friends: "Bạn", mail: "Thư" };
    const settings = { ...props, initialApp: PHONE_APP.SETTINGS, hudApps };
    expect(renderToStaticMarkup(createElement(PhonePanel, settings))).not.toContain("Chỉnh trang chủ");
    const html = renderToStaticMarkup(createElement(PhonePanel, {
      ...settings, hudApps: { ...hudApps, chat: "Chat" },
    }));
    expect(html).toContain("Ghim Góp ý lên đầu");
    expect(html).toMatch(/11(<!-- -->)?\. (<!-- -->)?Góp ý/);
  });

  it("giữ bốn ứng dụng cố định và hiện thông báo theo từng ứng dụng", () => {
    const html = renderPhone(null, true, { [PHONE_APP.TODAY]: 1, [PHONE_APP.EVENTS]: 2, [PHONE_APP.FARM]: 1, [PHONE_APP.GARAGE]: 0 });
    const labels = [
      ...html.matchAll(/class="ph-app(?: dock)?" aria-label="([^"]+)"/g),
    ].map((match) => match[1]?.replaceAll("&amp;", "&"));
    expect(labels).toEqual([
      "Việc làm",
      "Hôm nay, có thông báo mới",
      "Sự Kiện, có thông báo mới",
      "Khám phá",
      "Vườn & Thú, có thông báo mới",
      "Lán Xe",
      "Hợp tác xã",
      "Ví & Chợ",
      "Cài đặt",
      "Góp ý",
      "Crab, có đơn mới",
      "Bản Đồ",
      "Bạn bè",
      "Hộp thư",
    ]);
    expect(html.match(/class="ph-badge"/g)).toHaveLength(4);
    expect(renderPhone()).not.toContain("ph-badge");
    expect(html).not.toMatch(
      /ph-pager|ph-dots|Hạt Giống|Thu Mua|Đơn Hàng|Nhiệm vụ|Bạn Bè|Hộp Thư|Chợ trời/,
    );
  });

  it.each([
    [PHONE_APP.CAREERS, "Đang tải thẻ nghề"],
    [PHONE_APP.TODAY, "Danh sách hôm nay"],
    [PHONE_APP.CRAB, "Bảng giao hàng"],
    [PHONE_APP.EVENTS, "Sự kiện Xóm Vườn"],
    [PHONE_APP.FARM, "Các cây đã chín"],
    [PHONE_APP.GARAGE, "Xe của bạn"],
    [PHONE_APP.GUILD, "Danh bạ hợp tác xã"],
    [PHONE_APP.WALLET, "Lịch sử giao dịch"],
    [PHONE_APP.SETTINGS, "Riêng tư và hình nền"],
    [PHONE_APP.FEEDBACK, "Gửi góp ý"],
  ] as const)("render %s trong khung điện thoại", (app, content) => {
    const html = renderPhone(app);
    expect(html).toContain('class="ph-inline-body"');
    expect(html).toContain(content);
    expect(html).toContain('aria-label="Về màn hình chính"');
    expect(html).toContain("Phóng to");
    expect(html).not.toContain("ph-expanded");
  });

  it("mở app HUD trong điện thoại và hiện badge riêng của app", () => {
    const hudApps = {
      [PHONE_APP.QUESTS]: "Danh sách nhiệm vụ",
      [PHONE_APP.CHAT]: "Tin nhắn khu vực",
    };
    const launcher = renderToStaticMarkup(createElement(PhonePanel, {
      ...props, hudApps, badges: { [PHONE_APP.QUESTS]: 2, [PHONE_APP.CHAT]: 0 },
    }));
    expect(launcher).toContain('aria-label="Nhiệm vụ, có thông báo mới"');
    expect(launcher).toContain('aria-label="Chat"');
    expect(launcher.match(/class="ph-badge"/g)).toHaveLength(1);
    expect(launcher).not.toContain('aria-label="Túi"');

    const quest = renderToStaticMarkup(createElement(PhonePanel, {
      ...props, hudApps, initialApp: PHONE_APP.QUESTS,
    }));
    expect(quest).toContain('data-phone-app="quests">Danh sách nhiệm vụ');
    expect(quest).toContain('aria-label="Về màn hình chính"');
  });

  it("Bản Đồ phóng to trong máy và vẫn có bộ lọc Việc làm", () => {
    const html = renderPhone(PHONE_APP.MAP);
    expect(html).toContain("Phóng to");
    expect(html).toContain('aria-label="Về màn hình chính"');
    expect(html).toContain("Việc làm");
  });

  it("Ví có bộ lọc tiếng Việt với Tất cả được chọn ban đầu", () => {
    const html = renderToStaticMarkup(createElement(PhoneWallet, { onNavigate: vi.fn(), profile: { gold: "0", gems: 0, tickets: 0 } }));
    expect(html).toContain("Mục tiêu tiết kiệm");
    expect(html).not.toContain("Chỉ đường đến cửa hàng");
    expect(html).toContain('aria-pressed="true">Tất cả</button>');
    expect(html).toContain('aria-pressed="false">Vào</button>');
    expect(html).toContain('aria-pressed="false">Ra</button>');
  });

  it("Ví nhóm theo ngày Việt Nam và thể hiện từng chiều khi đổi tiền", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T17:15:00Z"));
    try {
      vi.mocked(useState).mockReturnValueOnce([{
        items: [
          { id: "1", createdAt: "2026-12-06T17:05:00Z", reason: "Đổi tiền", changes: { gold: "-300", gems: "1", tickets: "0" } },
          { id: "2", createdAt: "2026-12-06T16:55:00Z", reason: "Nhận thưởng", changes: { gold: "450", gems: "0", tickets: "0" } },
          { id: "3", createdAt: "2026-12-05T16:30:00Z", reason: "Mua vé", changes: { gold: "-50", gems: "0", tickets: "0" } },
        ],
        nextCursor: null,
      }, vi.fn()]);
      const html = renderToStaticMarkup(createElement(PhoneWallet, { onNavigate: vi.fn(), profile: { gold: "600", gems: 1, tickets: 0 } }));
      expect(html).toMatch(/Hôm nay.*Đổi tiền.*Hôm qua.*Nhận thưởng.*05\/12.*Mua vé/);
      expect(html).toContain("−300 Xu");
      expect(html).toContain("+1 Ngọc");
      expect(html).toContain("+450 Xu");
    } finally {
      vi.useRealTimers();
    }
  });

  it("hướng dẫn nhiệm vụ ngày giao đơn ở nút Đơn hàng", () => {
    expect(
      DAILY_QUEST_POOL.find((quest) => quest.code === "d_order")?.locations,
    ).toEqual([{ label: "Nút Đơn hàng ở vườn nhà" }]);
  });
});
