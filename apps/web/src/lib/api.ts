// Gọi API người chơi (ADR-043): access token chỉ giữ trong bộ nhớ, refresh token nằm trong cookie httpOnly do API đặt.
import { ApiRoutes, type ChangePasswordRequest, type RegisterRequest, type ResetPasswordRequest } from "@avoria/contracts";

const CHANGE_PASSWORD_PATH = `${ApiRoutes.AUTH.BASE}/${ApiRoutes.AUTH.CHANGE_PASSWORD}`;
const REFRESH_PATH = `${ApiRoutes.AUTH.BASE}/${ApiRoutes.AUTH.REFRESH}`;
const LOGOUT_PATH = `${ApiRoutes.AUTH.BASE}/${ApiRoutes.AUTH.LOGOUT}`;
const SESSION_REPLACED = "SESSION_REPLACED";
// Dùng dot notation để Next.js/Turbopack inline giá trị lúc build tĩnh
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let passwordChange: Promise<void> | null = null;

export const pendingPasswordChange = () => passwordChange;

/** Lỗi có lời nhắn tiếng Việt sẵn để hiện cho người chơi. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details: string[] = [],
    public readonly code?: string,
  ) {
    super(message);
  }
}

/** Máy khác vừa đăng nhập tài khoản này: bỏ phiên, về trang đăng nhập kèm lời báo. */
export function leaveReplacedSession() {
  accessToken = null;
  if (typeof window !== "undefined") {
    const query = new URLSearchParams({ replaced: "1" });
    if (window.location.pathname === "/tai-khoan") query.set("next", "/tai-khoan");
    window.location.replace(`/login?${query}`);
  }
}

async function send(path: string, init: RequestInit = {}, onDate?: (date: string | null) => void) {
  const sentToken = accessToken;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(
      "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.",
      0,
    );
  }
  onDate?.(res.headers.get("X-Server-Time") ?? res.headers.get("Date"));
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (body?.code === "SESSION_REPLACED") {
      if (path !== CHANGE_PASSWORD_PATH && path !== REFRESH_PATH) {
        await passwordChange?.catch(() => undefined);
      }
      if (sentToken === accessToken) leaveReplacedSession();
    }
    const msg = Array.isArray(body?.message) ? body.message[0] : body?.message;
    throw new ApiError(
      msg && msg !== "Internal server error"
        ? msg
        : "Có lỗi xảy ra, thử lại sau ít phút.",
      res.status,
      body?.errors ?? [],
      body?.code,
    );
  }
  if (body === null && res.status !== 204) {
    throw new ApiError("Chưa nhận được kết quả từ máy chủ, hãy thử lại.", 0);
  }
  return body?.data;
}

/** Đã có access token trong bộ nhớ (vừa đăng nhập/đăng ký, chuyển trang trong app) thì không cần refresh. */
export const hasSession = () => accessToken !== null;
export const getAccessToken = () => accessToken;

// Chỉ dùng subject để tránh gửi lại thao tác dưới tài khoản mới khi cookie đổi ở tab khác.
function tokenAccount(token: string | null): string | undefined {
  const payload = token?.split(".")[1];
  if (!payload) return undefined;
  try {
    const { sub } = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/")));
    return typeof sub === "string" ? sub : undefined;
  } catch {
    return undefined;
  }
}

// Lỗi mạng (API tạm tắt khi dev khởi động lại, rớt mạng): thử lại vài lần trước khi bỏ, báo trang hiện "đang kết nối lại"
const REFRESH_RETRIES = 3,
  REFRESH_RETRY_MS = 1500;
let onReconnect: ((on: boolean) => void) | null = null;
export const setReconnectListener = (cb: ((on: boolean) => void) | null) => void (onReconnect = cb);

/**
 * Xin access token mới bằng cookie refresh; nhiều request 401 cùng lúc chỉ refresh 1 lần.
 * false = phiên hết thật (server từ chối); vẫn mất kết nối sau mọi lần thử thì ném ApiError status 0.
 */
export function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  const startingToken = accessToken;
  const expectedAccount = tokenAccount(startingToken);
  const refresh = async () => {
    for (let i = 0; ; i++) {
      try {
        const { accessToken: nextToken } = await send(REFRESH_PATH, { method: "POST" });
        if (accessToken !== startingToken) return false;
        if (expectedAccount && tokenAccount(nextToken) !== expectedAccount) {
          leaveReplacedSession();
          throw new ApiError("Phiên đăng nhập đã đổi tài khoản", 401, [], SESSION_REPLACED);
        }
        accessToken = nextToken;
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          if (accessToken === startingToken) accessToken = null;
          if (e.code === SESSION_REPLACED) throw e;
          return false;
        }
        if (!(e instanceof ApiError && e.status === 0) || i >= REFRESH_RETRIES) throw e;
        onReconnect?.(true);
        await new Promise((r) => setTimeout(r, REFRESH_RETRY_MS));
      }
    }
  };
  // Các tab chia sẻ cookie, nên phải hoàn tất vòng quay trước khi tab khác đọc lại.
  const locks = globalThis.navigator?.locks;
  refreshing = Promise.resolve(locks ? locks.request("avoria:refresh-session", refresh) : refresh())
    .finally(() => {
      onReconnect?.(false);
      refreshing = null;
    });
  return refreshing;
}

/** Request kèm access token; hết hạn (401) thì refresh 1 lần rồi gửi lại. */
export async function api<T = unknown>(
  path: string,
  init?: RequestInit,
  onDate?: (date: string | null) => void,
): Promise<T> {
  const requestAccount = tokenAccount(accessToken);
  try {
    return await send(path, init, onDate);
  } catch (e) {
    if (
      e instanceof ApiError &&
      e.status === 401 &&
      e.code !== SESSION_REPLACED &&
      (!path.startsWith("v1/auth/") || path === CHANGE_PASSWORD_PATH || path === LOGOUT_PATH) &&
      (!requestAccount || requestAccount === tokenAccount(accessToken)) &&
      (await refreshSession()) &&
      (!requestAccount || requestAccount === tokenAccount(accessToken))
    )
      return send(path, init, onDate);
    throw e;
  }
}

// Thao tác có tiền/vật phẩm: lỗi mạng hoặc 5xx thì chưa biết server đã làm chưa, nên bấm lại cùng thao tác
// (cùng path + body) gửi lại key cũ để server trả kết quả cũ thay vì trừ lần hai. Server trả lời rõ thì bỏ key.
const retryKeys = new Map<string, string>();
export async function idempotentApi<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const sig = `${init.method ?? "POST"} ${path} ${typeof init.body === "string" ? init.body : ""}`;
  const key = retryKeys.get(sig) ?? crypto.randomUUID();
  retryKeys.set(sig, key);
  try {
    const result = await api<T>(path, { ...init, headers: { ...init.headers, "Idempotency-Key": key } });
    retryKeys.delete(sig);
    return result;
  } catch (e) {
    if (e instanceof ApiError && e.status > 0 && e.status < 500 && e.code !== "IDEMPOTENCY_PENDING") retryKeys.delete(sig);
    throw e;
  }
}

const forgotPath = `${ApiRoutes.AUTH.BASE}/${ApiRoutes.AUTH.FORGOT_PASSWORD}`;
export async function recoveryEnabled(): Promise<boolean> {
  return (await send(forgotPath, { cache: "no-store" })).enabled === true;
}

export function recoverPassword(body: { email: string } | ResetPasswordRequest): Promise<{ message: string }> {
  const path = "email" in body ? forgotPath : `${ApiRoutes.AUTH.BASE}/${ApiRoutes.AUTH.RESET_PASSWORD}`;
  return send(path, { method: "POST", body: JSON.stringify(body) });
}

export async function login(email: string, password: string) {
  const d = await send("v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  accessToken = d.accessToken;
}

export async function register(body: RegisterRequest) {
  const d = await send("v1/auth/register", {
    method: "POST",
    body: JSON.stringify(body),
  });
  accessToken = d.accessToken;
}

export async function logout() {
  const confirmed = await api(LOGOUT_PATH, { method: "POST" }).then(() => true, () => false);
  accessToken = null;
  return confirmed;
}

export function changePassword(body: ChangePasswordRequest) {
  passwordChange ??= api<{ accessToken: string }>(CHANGE_PASSWORD_PATH, {
      method: "POST",
      body: JSON.stringify(body),
    })
    .then((result) => {
      accessToken = result.accessToken;
    })
    .finally(() => {
      passwordChange = null;
    });
  return passwordChange;
}

export function displayNameAvailable(name: string) {
  return send(
    `v1/auth/display-name-available?name=${encodeURIComponent(name)}`,
  ) as Promise<{
    available: boolean;
    reason?: string;
  }>;
}
