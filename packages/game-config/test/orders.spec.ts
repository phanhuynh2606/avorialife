import { describe, it, expect } from "vitest";
import {
  COOKING_CONFIG,
  CROPS_CONFIG,
  LIVESTOCK_CONFIG,
  ORDERS_CONFIG,
  generateOrder,
  orderGoods,
} from "../src/index";

describe("orders", () => {
  it("cùng seed ra cùng đơn; Lv 3 một loại hàng, số lượng 3 + floor(cấp/4), Xu ×1,5 làm tròn lên", () => {
    const goods = orderGoods(3, CROPS_CONFIG, LIVESTOCK_CONFIG, COOKING_CONFIG);
    expect(goods.vip.map(({ code }) => code)).toEqual([
      "dish_banh_mi_nuong", "dish_ca_rot_luoc", "dish_grilled_corn",
    ]);
    expect(orderGoods(3, CROPS_CONFIG, LIVESTOCK_CONFIG, {
      ...COOKING_CONFIG, unlockLevel: 4,
    }).vip).toEqual([]);
    const a = generateOrder("p:d:0:0", 3, false, goods.normal, ORDERS_CONFIG)!;
    expect(generateOrder("p:d:0:0", 3, false, goods.normal, ORDERS_CONFIG)).toEqual(a);
    expect(a.items).toHaveLength(1);
    expect(a.items[0]!.quantity).toBe(3);
    const price = goods.normal.find((g) => g.code === a.items[0]!.code)!.sellXu;
    expect(a.rewardXu).toBe(Math.ceil(price * 3 * 1.5));
    expect(a.xp).toBe(10 + 3 * 3);
  });

  it("Lv 10+ hai loại hàng khác nhau; số lượng tối đa 8; chỉ hàng đã mở khóa", () => {
    const goods = orderGoods(40, CROPS_CONFIG, LIVESTOCK_CONFIG, COOKING_CONFIG);
    const o = generateOrder("x", 40, false, goods.normal, ORDERS_CONFIG)!;
    expect(o.items).toHaveLength(2);
    expect(o.items[0]!.code).not.toBe(o.items[1]!.code);
    expect(o.items[0]!.quantity).toBe(8);
    const low = orderGoods(3, CROPS_CONFIG, LIVESTOCK_CONFIG, COOKING_CONFIG).normal;
    expect(low.every((g) => g.code.startsWith("crop_"))).toBe(true);
  });

  it("đơn VIP chỉ đòi món nấu, Xu ×1,8", () => {
    const goods = orderGoods(18, CROPS_CONFIG, LIVESTOCK_CONFIG, COOKING_CONFIG);
    const o = generateOrder("v", 18, true, goods.vip, ORDERS_CONFIG)!;
    expect(o.items.every((i) => i.code.startsWith("dish_") && i.quantity === 1)).toBe(true);
    const raw = o.items.reduce(
      (s, i) => s + goods.vip.find((g) => g.code === i.code)!.sellXu,
      0,
    );
    expect(o.rewardXu).toBe(Math.ceil(raw * 1.8));
    expect(o.xp).toBe(30 + 3 * 18);
  });
});
