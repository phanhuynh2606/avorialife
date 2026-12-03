// Gửi lỗi lên Sentry (OPS-01). Không có SENTRY_DSN (dev, test) thì tắt hẳn; import file này đầu tiên trong entry.
import * as Sentry from "@sentry/node";

const dsn = process.env["SENTRY_DSN"];
if (dsn)
  Sentry.init({
    dsn,
    environment: process.env["NODE_ENV"] ?? "development",
    initialScope: { tags: { service: "realtime" } },
    // Chỉ bắt lỗi, không tracing (giữ hạn mức gói miễn phí); lỗi đã bắt rồi console.error cũng được gửi
    integrations: [Sentry.captureConsoleIntegration({ levels: ["error"] })],
    // Không đưa body (mật khẩu), cookie, header token của người chơi ra dịch vụ ngoài
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        delete event.request.headers;
      }
      return event;
    },
  });
