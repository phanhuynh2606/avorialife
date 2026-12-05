import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { NotificationFeedPanel } from "../src/components/notifications/NotificationFeedPanel";

it("lỗi feed cá nhân hiện thông báo lỗi và nút Thử lại", () => {
  const html = renderToStaticMarkup(
    createElement(NotificationFeedPanel, {
      feed: null,
      announcements: [],
      onClose: () => undefined,
      onRead: async () => undefined,
    }),
  );
  expect(html).toContain("Không tải được thông báo cá nhân.");
  expect(html).toMatch(/<button[^>]*>Thử lại<\/button>/);
  expect(html).not.toContain("Đang tải thông báo…");
});
