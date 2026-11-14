// Gọi API người chơi (ADR-043): access token chỉ giữ trong bộ nhớ, refresh token nằm trong cookie httpOnly do API đặt.
export const API_URL =
  process.env["NEXT_PUBLIC_API_URL"] || "http://localhost:4000";

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

/** Lỗi có lời nhắn tiếng Việt sẵn để hiện cho người chơi. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details: string[] = [],
  ) {
    super(message);
  }
}

async function send(path: string, init: RequestInit = {}, onDate?: (date: string | null) => void) {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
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
    const msg = body?.message;
    throw new ApiError(
      (Array.isArray(msg) ? msg[0] : msg) ||
        "Có lỗi xảy ra, thử lại sau ít phút.",
      res.status,
      body?.errors ?? [],
    );
  }
  return body?.data;
}

/** Xin access token mới bằng cookie refresh; nhiều request 401 cùng lúc chỉ refresh 1 lần. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= send("v1/auth/refresh", { method: "POST" })
    .then((d) => {
      accessToken = d.accessToken;
      return true;
    })
    .catch(() => {
      accessToken = null;
      return false;
    })
    .finally(() => {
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
  try {
    return await send(path, init, onDate);
  } catch (e) {
    if (
      e instanceof ApiError &&
      e.status === 401 &&
      !path.startsWith("v1/auth/") &&
      (await refreshSession())
    )
      return send(path, init, onDate);
    throw e;
  }
}

export async function login(email: string, password: string) {
  const d = await send("v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  accessToken = d.accessToken;
}

export async function register(body: {
  email: string;
  password: string;
  displayName: string;
}) {
  const d = await send("v1/auth/register", {
    method: "POST",
    body: JSON.stringify(body),
  });
  accessToken = d.accessToken;
}

export async function logout() {
  await api("v1/auth/logout", { method: "POST" }).catch(() => undefined);
  accessToken = null;
}

export function displayNameAvailable(name: string) {
  return send(
    `v1/auth/display-name-available?name=${encodeURIComponent(name)}`,
  ) as Promise<{
    available: boolean;
    reason?: string;
  }>;
}
