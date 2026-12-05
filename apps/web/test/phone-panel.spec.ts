import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createGameBridge } from "@avoria/game-client/bridge";
import { describe, expect, it, vi } from "vitest";
import { PhonePanel, phoneAppScreen } from "../src/components/PhonePanel";
import { phoneAppBadges } from "../src/hooks/use-badges";

describe("Điện thoại", () => {
  it("hiện chấm đỏ đúng app từ số đếm của HUD và ẩn mục có số 0", () => {
    const badges = phoneAppBadges({
      order: 2,
      friend: 1,
      mail: 0,
      quest: 3,
      gift: 4,
    });
    const html = renderToStaticMarkup(
      createElement(PhonePanel, {
        badges,
        bridge: createGameBridge(),
        inCity: false,
        level: 1,
        targetCode: null,
        onTargetCodeChange: vi.fn(),
        onNotice: vi.fn(),
        onClose: vi.fn(),
        onOpenApp: vi.fn(),
        overview: {
          profile: null,
          daily: null,
          pets: [],
          vehicleState: { active: null, vehicles: [] },
          shipper: {
            board: null,
            error: "",
            target: null,
            clockOffset: 0,
            refresh: vi.fn(),
          },
        },
      }),
    );
    expect(html).toMatch(
      /class="ph-badge"[^>]*>2<\/b><\/span><strong>Đơn Hàng/,
    );
    expect(html).toMatch(/class="ph-badge"[^>]*>1<\/b><\/span><strong>Bạn Bè/);
    expect(html).toMatch(
      /class="ph-badge"[^>]*>3<\/b><\/span><strong>Nhiệm vụ/,
    );
    expect(html.match(/class="ph-badge"/g)).toHaveLength(3);
  });

  it.each(["map", "shipper", "market", "home", "quest", "garage"] as const)(
    "mở %s trong điện thoại",
    (app) => expect(phoneAppScreen(app)).toBe(app),
  );

  it("giữ lối mở bảng đầy đủ và trang sự kiện", () => {
    expect(phoneAppScreen("guild")).toBe("panel");
    expect(phoneAppScreen("orders")).toBe("panel");
    expect(phoneAppScreen("events")).toBe("events");
  });
});
