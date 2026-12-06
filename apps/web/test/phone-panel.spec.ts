import { createElement, useState, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createGameBridge } from "@avoria/game-client/bridge";
import { DAILY_QUEST_POOL } from "@avoria/game-config";
import { describe, expect, it, vi } from "vitest";
import {
  PHONE_APP,
  PhonePanel,
  type PhoneApp,
} from "../src/components/PhonePanel";

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useState: vi.fn(react.useState) };
});

const props: ComponentProps<typeof PhonePanel> = {
  bridge: createGameBridge(),
  inCity: false,
  level: 1,
  targetCode: null,
  onTargetCodeChange: vi.fn(),
  onNotice: vi.fn(),
  onClose: vi.fn(),
  onExpandMap: vi.fn(),
  daily: null,
  apps: {
    [PHONE_APP.CRAB]: "Bảng giao hàng",
    [PHONE_APP.FARM]: "Các cây đã chín",
    [PHONE_APP.GARAGE]: "Xe của bạn",
    [PHONE_APP.GUILD]: "Danh bạ hợp tác xã",
    [PHONE_APP.WALLET]: "Lịch sử giao dịch",
  },
};

function renderPhone(screen: PhoneApp | null = null, crabBadge = false) {
  if (screen) vi.mocked(useState).mockReturnValueOnce([screen, vi.fn()]);
  return renderToStaticMarkup(
    createElement(PhonePanel, { ...props, crabBadge }),
  );
}

describe("Điện thoại", () => {
  it("chỉ có 7 app trên một màn hình, với badge dành cho Crab", () => {
    const html = renderPhone(null, true);
    const labels = [
      ...html.matchAll(/class="ph-app(?: dock)?" aria-label="([^"]+)"/g),
    ].map((match) => match[1]?.replaceAll("&amp;", "&"));
    expect(labels).toEqual([
      "Crab, có đơn mới",
      "Sự Kiện",
      "Vườn & Thú",
      "Lán Xe",
      "Hợp tác xã",
      "Ví",
      "Bản Đồ",
    ]);
    expect(html.match(/class="ph-badge"/g)).toHaveLength(1);
    expect(renderPhone()).not.toContain("ph-badge");
    expect(html).not.toMatch(
      /ph-pager|ph-dots|Hạt Giống|Thu Mua|Đơn Hàng|Nhiệm vụ|Bạn Bè|Hộp Thư|Chợ/,
    );
  });

  it.each([
    [PHONE_APP.CRAB, "Bảng giao hàng"],
    [PHONE_APP.EVENTS, "Sự kiện Xóm Vườn"],
    [PHONE_APP.FARM, "Các cây đã chín"],
    [PHONE_APP.GARAGE, "Xe của bạn"],
    [PHONE_APP.GUILD, "Danh bạ hợp tác xã"],
    [PHONE_APP.WALLET, "Lịch sử giao dịch"],
  ] as const)("render %s trong khung điện thoại", (app, content) => {
    const html = renderPhone(app);
    expect(html).toContain('class="ph-inline-body"');
    expect(html).toContain(content);
    expect(html).toContain("‹ Về");
    expect(html).not.toContain("Phóng to");
    expect(props.onExpandMap).not.toHaveBeenCalled();
  });

  it("chỉ Bản Đồ có nút Phóng to và vẫn có bộ lọc Việc làm", () => {
    const html = renderPhone(PHONE_APP.MAP);
    expect(html).toContain("Phóng to");
    expect(html).toContain("‹ Về");
    expect(html).toContain("Việc làm");
  });

  it("hướng dẫn nhiệm vụ ngày giao đơn ở nút Đơn hàng", () => {
    expect(
      DAILY_QUEST_POOL.find((quest) => quest.code === "d_order")?.locations,
    ).toEqual([{ label: "Nút Đơn hàng ở vườn nhà" }]);
  });
});
