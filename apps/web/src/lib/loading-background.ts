export const CITY_LOADING_BG = "/images/city-loading-bg.webp";
export const FARM_LOADING_BG = "/images/farm-loading-bg.webp";
const LAST_LOADING_AREA = "avoria.loading.area";
const BACKGROUND_WAIT_MS = 400;

const images = new Map<string, Promise<void>>();

function decodeBackground(src: string) {
  const pending = images.get(src);
  if (pending) return pending;
  const image = new Image();
  image.src = src;
  const decoded = image.decode().catch(() => {
    images.delete(src);
  });
  images.set(src, decoded);
  return decoded;
}

export async function prepareLoadingBackground(src: string) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let paint = 0;
  let afterPaint = 0;
  let active = true;
  try {
    await Promise.race([
      new Promise<void>((resolve) => {
        void decodeBackground(src).then(() => {
          if (!active) return;
          // Cho ảnh trong LoadingScreen đi qua một lần vẽ trước khi dựng cảnh.
          paint = requestAnimationFrame(() => {
            afterPaint = requestAnimationFrame(() => resolve());
          });
        });
      }),
      new Promise<void>((resolve) => {
        timeout = setTimeout(resolve, BACKGROUND_WAIT_MS);
      }),
    ]);
  } finally {
    active = false;
    clearTimeout(timeout);
    cancelAnimationFrame(paint);
    cancelAnimationFrame(afterPaint);
  }
}

/** Tải trước phần 3D khi khách sắp vào chơi (rê vào nút, đăng nhập, chọn ngoại hình); lỗi thì trang game tự tải lại. */
export function prefetchGame() {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  void import("@avoria/game-client").catch(() => {});
}

export function rememberedLoadingBackground() {
  try {
    if (localStorage.getItem(LAST_LOADING_AREA) === "city")
      return CITY_LOADING_BG;
  } catch {
    // Trình duyệt có thể chặn bộ nhớ cục bộ.
  }
  return FARM_LOADING_BG;
}

export function rememberLoadingArea(area: "farm" | "city") {
  try {
    localStorage.setItem(LAST_LOADING_AREA, area);
  } catch {
    // Trình duyệt có thể chặn bộ nhớ cục bộ.
  }
}

export function prefetchOtherLoadingBackground(area: "farm" | "city") {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  if (connection?.saveData) return;
  const src = area === "farm" ? CITY_LOADING_BG : FARM_LOADING_BG;
  if (typeof requestIdleCallback !== "function") return;
  const idle = requestIdleCallback(() => {
    void decodeBackground(src);
    // Game vẽ liên tục nên không có timeout thì lúc rảnh không bao giờ tới.
  }, { timeout: 3000 });
  return () => cancelIdleCallback(idle);
}
