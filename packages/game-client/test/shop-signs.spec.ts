import { expect, it } from "vitest";
import { HANOI_MAP, type HanoiPolygon } from "@avoria/game-config";
import { HANOI_SHOP_SIGNS, houseHash } from "../src/hanoi/hanoi-houses";
import { signGeometry, frontageGeometry } from "../src/hanoi/frontage";

// Chiều cao 1 dải biển trong atlas 512 px của StreetSignboards; 4096 px là giới hạn texture giả định.
const SIGN_PX = 112;
const MAX_TEXTURE = 4096;
// Bề rộng chữ tối đa fillText cho phép ở font bold 40px; 20 ký tự in hoa có dấu là vừa khít.
const MAX_TEXT = 20;

function luminance(hex: string) {
  const channel = (offset: number) => {
    const c = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

it("20 biển hiệu quán: tên không trùng, in hoa có dấu, ≤ 20 ký tự, đọc được (WCAG ≥ 4.5)", () => {
  expect(HANOI_SHOP_SIGNS.length).toBe(20);
  const texts = HANOI_SHOP_SIGNS.map(({ text }) => text);
  expect(new Set(texts).size).toBe(texts.length);
  for (const { text, bg, fg } of HANOI_SHOP_SIGNS) {
    expect(text.length, text).toBeLessThanOrEqual(MAX_TEXT);
    expect(text, text).toBe(text.toUpperCase());
    expect(contrast(bg, fg), text).toBeGreaterThanOrEqual(4.5);
  }
});

it("hai biển liền nhau không trùng cặp màu", () => {
  for (let i = 1; i < HANOI_SHOP_SIGNS.length; i++) {
    const prev = HANOI_SHOP_SIGNS[i - 1]!;
    const cur = HANOI_SHOP_SIGNS[i]!;
    expect(
      prev.bg === cur.bg && prev.fg === cur.fg,
      `${prev.text} → ${cur.text}`,
    ).toBe(false);
  }
});

it("atlas 512 × (112 × số biển) vẫn nằm dưới giới hạn texture 4096 px", () => {
  expect(SIGN_PX * HANOI_SHOP_SIGNS.length).toBeLessThanOrEqual(MAX_TEXTURE);
});

it("mọi chỉ số biển hợp lệ đều rơi đúng 1 dải của atlas", () => {
  const n = HANOI_SHOP_SIGNS.length;
  for (let i = 0; i < n; i++) {
    const geometry = signGeometry(i, 1, 0, 0, 0, 0);
    const uv = geometry.getAttribute("uv");
    // Dải i (tính từ trên atlas) chiếm v ∈ [(n-1-i)/n, (n-i)/n]; so min/max để tránh sai số float ở biên.
    const vs = Array.from({ length: uv.count }, (_, k) => uv.getY(k));
    expect(Math.min(...vs)).toBeCloseTo((n - 1 - i) / n);
    expect(Math.max(...vs)).toBeCloseTo((n - i) / n);
    geometry.dispose();
  }
});

it("chỉ số biển chọn theo hash nhà luôn < số biển", () => {
  const n = HANOI_SHOP_SIGNS.length;
  let worst = -1;
  // 2 họ muối mà frontage.ts dùng: 54 + cạnh (lô OSM) và 40 + nhịp (nhà buôn).
  for (let id = 0; id < 300; id++) {
    const house = { id } as HanoiPolygon;
    for (let salt = 40; salt < 70; salt++) {
      worst = Math.max(worst, Math.floor(houseHash(house, salt) * n));
    }
  }
  expect(worst).toBe(n - 1);
});

it("biển thật trên bản đồ Hà Nội dùng đúng 20 dải của atlas, không lệch ra ngoài", () => {
  const n = HANOI_SHOP_SIGNS.length;
  const { signs } = frontageGeometry(HANOI_MAP);
  if (!signs) throw new Error("Bản đồ Hà Nội không dựng được biển hiệu nào");
  const uv = signs.getAttribute("uv");
  const rows = new Set<number>();
  for (let k = 0; k < uv.count; k += 4) {
    // Mỗi biển là 1 PlaneGeometry 4 đỉnh; v lớn nhất của đỉnh biên trên cho biết dải thứ mấy từ trên xuống.
    const v = Math.max(
      uv.getY(k),
      uv.getY(k + 1),
      uv.getY(k + 2),
      uv.getY(k + 3),
    );
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThanOrEqual(1);
    rows.add(n - Math.round(v * n));
  }
  // 300+ biển chọn theo hash nên phủ hết mọi dải; thiếu dải = chỗ chọn chỉ số bị hardcode số cũ.
  expect([...rows].sort((a, b) => a - b)).toEqual(
    Array.from({ length: n }, (_, i) => i),
  );
  signs.dispose();
}, 30_000);
