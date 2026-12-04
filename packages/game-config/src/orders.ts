// =============================================================
// Bảng đơn hàng (28.3 PD-25): 6 đơn thường/ngày từ Lv 3, 2 đơn VIP (món nấu) từ Lv 18
// =============================================================

export const ORDERS_CONFIG = {
  unlockLevel: 3,
  perDay: 6,
  rerollsPerDay: 2,
  xuMultiplier: 1.5,
  xpBase: 10,
  xpPerLevel: 3,
  qtyBase: 3,
  qtyLevelDivisor: 4,
  qtyMax: 8,
  twoItemsLevel: 10,
  vip: {
    unlockLevel: 18,
    perDay: 2,
    xuMultiplier: 1.8,
    xpBase: 30,
    xpPerLevel: 3,
  },
};

export type OrdersConfig = typeof ORDERS_CONFIG;
export interface OrderGood {
  code: string;
  name: string;
  sellXu: number;
}
export interface Order {
  vip: boolean;
  items: { code: string; name: string; quantity: number }[];
  rewardXu: number;
  xp: number;
}

/** Hàng người chơi đã tự làm ra được ở cấp này: nông sản, sản phẩm chuồng (đơn thường) và món nấu (đơn VIP). */
export function orderGoods(
  level: number,
  crops: Record<
    string,
    {
      unlockLevel: number;
      productCode: string;
      name: string;
      sellXuPerUnit: number;
    }
  >,
  livestock: Record<
    string,
    { unlockLevel: number; product?: OrderGood } | undefined
  >,
  cooking: {
    unlockLevel: number;
    recipes: Record<
      string,
      { unlockLevel: number; code: string; name: string; sellXu: number }
    >;
  },
): { normal: OrderGood[]; vip: OrderGood[] } {
  return {
    normal: [
      ...Object.values(crops)
        .filter((c) => c.unlockLevel <= level)
        .map((c) => ({
          code: c.productCode,
          name: c.name,
          sellXu: c.sellXuPerUnit,
        })),
      ...Object.values(livestock).flatMap((l) =>
        l?.product && l.unlockLevel <= level ? [l.product] : [],
      ),
    ],
    vip: level < cooking.unlockLevel ? [] : Object.values(cooking.recipes)
      .filter((r) => r.unlockLevel <= level)
      .map((r) => ({ code: r.code, name: r.name, sellXu: r.sellXu })),
  };
}

// Số ngẫu nhiên cố định theo seed (FNV-1a): cùng người, cùng ngày, cùng ô, cùng lần đổi luôn ra cùng đơn.
// Không dùng node:crypto vì package này chạy cả ở client.
function seeded(seed: string) {
  let n = 0;
  return () => {
    let h = 0x811c9dc5;
    for (const ch of `${seed}:${n++}`)
      h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    return h / 0x1_0000_0000;
  };
}

/** Sinh 1 đơn từ seed; trả null khi chưa có hàng nào để đặt. */
export function generateOrder(
  seed: string,
  level: number,
  vip: boolean,
  goods: OrderGood[],
  cfg: OrdersConfig,
): Order | null {
  if (!goods.length) return null;
  const rand = seeded(seed);
  const pool = [...goods];
  const kinds = Math.min(
    pool.length,
    vip ? 1 + Math.floor(rand() * 2) : level >= cfg.twoItemsLevel ? 2 : 1,
  );
  const qty = vip
    ? 1
    : Math.min(
        cfg.qtyMax,
        cfg.qtyBase + Math.floor(level / cfg.qtyLevelDivisor),
      );
  const picked = Array.from(
    { length: kinds },
    () => pool.splice(Math.floor(rand() * pool.length), 1)[0]!,
  );
  const raw = picked.reduce((s, g) => s + g.sellXu * qty, 0);
  const r = vip ? cfg.vip : cfg;
  return {
    vip,
    items: picked.map((g) => ({ code: g.code, name: g.name, quantity: qty })),
    rewardXu: Math.ceil(raw * r.xuMultiplier),
    xp: r.xpBase + r.xpPerLevel * level,
  };
}
