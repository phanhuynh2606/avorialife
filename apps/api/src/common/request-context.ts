import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

// Mỗi request một mã: audit, log và Sentry cùng lần theo một thao tác Admin mà không phải truyền tay qua từng hàm
const store = new AsyncLocalStorage<{ requestId: string }>();
const SAFE_ID = /^[A-Za-z0-9_-]{8,64}$/;

export const currentRequestId = (): string | undefined => store.getStore()?.requestId;

/** Middleware Express: nhận X-Request-Id hợp lệ từ client (để Admin đối chiếu) hoặc tự sinh, trả lại qua header. */
export function requestContext(
  req: { headers: Record<string, string | string[] | undefined> },
  res: { setHeader(k: string, v: string): void },
  next: () => void,
) {
  const incoming = req.headers["x-request-id"];
  const requestId = typeof incoming === "string" && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader("X-Request-Id", requestId);
  store.run({ requestId }, next);
}
