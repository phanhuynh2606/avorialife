import type { CareerIntent, Cup, Register } from "@avoria/contracts";
import type { CareerRules } from "@avoria/game-config";

export function openRegister(r: CareerRules, now: number): Register {
  const names = ["Sữa", "Bánh", "Nước ép"];
  const icons = ["prod_milk", "dish_egg_milk_bread", "dish_nuoc_ep_dua_hau"];
  return {
    goods: r.retailPrices.map((price, i) => ({
      price,
      name: names[i]!,
      icon: icons[i]!,
    })),
    transferAt: null,
    verified: false,
    shortages: 0,
    mistakes: 0,
    shelf: [0, 1, 2],
    basket: [0, 1, 2],
    scanned: [],
    bag: [],
    cancelled: null,
    returned: false,
    cash: r.retailCash,
    change: [],
    notes: r.retailNotes,
    waitingSince: now,
    nextCustomer: now + r.customerSeconds * 1000,
    stocked: false,
    counter: false,
  };
}

export function sell(
  c: Cup,
  intent: Extract<CareerIntent, { id: string }>,
  now: number,
  r: CareerRules,
  rank: number,
) {
  const s = c.register!;
  const a = intent.action;
  if (a === "quit") {
    c.quit = true;
    return;
  }
  if (a === "shelf" || a === "counter") {
    s.counter = a === "counter";
    c.message = s.counter
      ? "Chọn món rồi quét và bỏ túi."
      : "Chạm mặt hàng để xếp thêm lên kệ.";
    return;
  }
  const i = "index" in intent ? intent.index : -1;
  // Quầy 3D có thùng hàng ngay bên cạnh, nên đứng ở quầy vẫn xếp kệ được.
  if (a === "stock") {
    if (i < s.goods.length && s.shelf[i]! < 3) {
      s.shelf[i] = s.shelf[i]! + 1;
      s.stocked = true;
      c.message = s.counter ? "Đã xếp hàng." : "Đã xếp hàng. Có thể sang quầy.";
    }
    return;
  }
  if (!s.counter) return;
  const product = s.basket[i];
  if (a === "scan" && product !== undefined) {
    if (i === s.cancelled && s.returned) return;
    if (!s.shelf[product]!) {
      s.shortages++;
      c.message = "Hết hàng, hãy về kệ bổ sung.";
      return;
    }
    if (s.scanned.length >= s.basket.length * 2) return;
    if (s.scanned.includes(i)) s.mistakes++;
    c.message = s.scanned.includes(i)
      ? "Quét trùng! Hủy dòng dư trên hóa đơn."
      : "Đã quét. Bỏ món này vào túi.";
    s.scanned.push(i);
    if (
      c.completed > 0 &&
      s.cancelled === null &&
      s.scanned.length === 2 &&
      s.basket.length >= 3 &&
      (rank >= 2 || c.completed % 2 === 1)
    ) {
      s.cancelled = s.scanned[0]!;
      c.message = "Khách đổi ý. Hủy dòng và trả món được đánh dấu.";
    }
    return;
  }
  if (a === "void" && i < s.scanned.length) {
    if (s.transferAt !== null) {
      s.verified = false;
      s.transferAt = 0;
    }
    const id = s.scanned.splice(i, 1)[0]!;
    if (!s.scanned.includes(id)) s.bag = s.bag.filter((x) => x !== id);
    if (
      s.transferAt !== null &&
      s.bag.length === s.basket.length - Number(s.returned)
    )
      s.transferAt = now + r.transferSeconds * 1000;
    // Hủy món khách đổi ý là làm đúng việc, không phải sửa lỗi.
    if (id !== s.cancelled || s.scanned.includes(id)) c.fixes++;
    c.message = "Đã hủy một dòng.";
    return;
  }
  if (a === "return" && i === s.cancelled && !s.returned) {
    if (s.scanned.includes(i)) {
      c.message = "Hủy dòng trên hóa đơn trước.";
      return;
    }
    s.returned = true;
    if (s.transferAt !== null && s.bag.length === s.basket.length - 1)
      s.transferAt = now + r.transferSeconds * 1000;
    c.message = "Đã trả món lên kệ.";
    return;
  }
  if (a === "bag" && product !== undefined) {
    if (!s.scanned.includes(i) || s.bag.includes(i) || s.cancelled === i) {
      c.message = "Kiểm tra hóa đơn và món khách bỏ.";
      return;
    }
    s.bag.push(i);
    if (
      s.transferAt !== null &&
      s.bag.length === s.basket.length - Number(s.returned)
    )
      s.transferAt = now + r.transferSeconds * 1000;
    c.message = "Đã bỏ túi.";
    return;
  }
  if (a === "verify" && s.transferAt !== null) {
    if (!s.transferAt || now < s.transferAt) {
      c.message = "Chưa nhận được tiền. Kiểm tra lại sau khi bỏ túi đủ.";
      return;
    }
    s.verified = true;
    c.message = "Đã nhận chuyển khoản giả lập.";
    return;
  }
  if (
    a === "note" &&
    s.transferAt === null &&
    s.notes[i] !== undefined &&
    s.change.length < s.cash
  ) {
    s.change.push(s.notes[i]!);
    c.message = "Kiểm tra tiền thừa trước khi giao.";
    return;
  }
  if (a === "undo" && s.change.length) {
    s.change.pop();
    c.fixes++;
    c.message = "Đã lấy lại một tờ.";
    return;
  }
  if (a !== "checkout") return;
  if (!s.stocked) {
    c.message = "Bổ sung hàng trên kệ trước.";
    return;
  }
  if (s.cancelled !== null && !s.returned) {
    c.message = "Cần trả món khách bỏ.";
    return;
  }
  const wanted = s.basket.filter((_, j) => j !== s.cancelled);
  if (
    s.scanned.length !== wanted.length ||
    s.bag.length !== wanted.length ||
    s.basket.some(
      (_, j) =>
        j !== s.cancelled && (!s.scanned.includes(j) || !s.bag.includes(j)),
    )
  ) {
    c.message = "Kiểm tra quét thiếu, trùng hoặc chưa bỏ túi.";
    return;
  }
  if (s.shelf.some((n, j) => n < wanted.filter((p) => p === j).length)) {
    s.shortages++;
    c.message = "Không đủ hàng, hãy bổ sung kệ.";
    return;
  }
  const total = wanted.reduce((sum, j) => sum + s.goods[j]!.price, 0);
  if (s.transferAt !== null && !s.verified) {
    c.message = "Kiểm tra chuyển khoản trước khi giao.";
    return;
  }
  if (
    s.transferAt === null &&
    s.change.reduce((n, v) => n + v, 0) !== s.cash - total
  ) {
    s.mistakes++;
    c.message = "Tiền thừa chưa đúng. Có thể lấy lại từng tờ.";
    return;
  }
  for (const j of wanted) s.shelf[j] = s.shelf[j]! - 1;
  c.completed++;
  const pick = () => Math.floor(Math.random() * s.goods.length);
  const first = pick();
  s.basket = [first, c.completed % 2 ? first : pick(), pick()];
  s.scanned = [];
  s.bag = [];
  s.change = [];
  s.cancelled = null;
  s.returned = false;
  s.transferAt = c.completed % 2 === 1 ? 0 : null;
  s.verified = false;
  s.waitingSince = Math.min(now, s.nextCustomer);
  s.nextCustomer = now + r.customerSeconds * 1000;
  c.message = "Giao thành công! Kiểm tra kệ và giỏ tiếp theo.";
}
