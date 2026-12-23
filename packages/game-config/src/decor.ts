import { EVENT_DECOR } from "./events";

// =============================================================
// Đặt đồ trang trí trong vườn (PD-41, PO chốt 21/11/2026: đặt tự do theo lưới 1 m, xoay 90°, thay 16 điểm cố định)
// Chỉ đặt trong các vùng cỏ trống bên dưới (né ruộng, nhà, ao, chuồng, lối đi); server kiểm trong vùng + không chồng.
// =============================================================

export interface DecorItem {
  name: string;
  w: number;
  d: number;
  priceXu?: number;
  unlockLevel?: number;
}

// Tách đợt bán để nâng snapshot cũ mà không mở lại món Admin đã gỡ.
export const DECOR_V2_ITEMS = {
  decor_cong_tre: { name: "Cổng tre leo hoa", w: 3, d: 1, priceXu: 3400, unlockLevel: 15 },
  decor_ho_koi: { name: "Hồ cá koi mini có cầu", w: 3, d: 1, priceXu: 5500, unlockLevel: 23 },
  decor_gian_thien_ly: { name: "Giàn thiên lý", w: 2, d: 2, priceXu: 2800, unlockLevel: 12 },
  decor_choi_la: { name: "Chòi lá ngồi trà", w: 2, d: 2, priceXu: 6000, unlockLevel: 25 },
  decor_cay_neu: { name: "Cây nêu", w: 1, d: 1, priceXu: 650, unlockLevel: 3 },
  decor_cau_ao: { name: "Cầu ao rửa chân", w: 2, d: 1, priceXu: 1050, unlockLevel: 6 },
  decor_bep_cui: { name: "Bếp củi nướng ngoài trời", w: 1, d: 1, priceXu: 1800, unlockLevel: 9 },
  decor_ruong_bac_thang: { name: "Tiểu cảnh ruộng bậc thang", w: 2, d: 1, priceXu: 4200, unlockLevel: 19 },
};

export const DECOR_V3_ITEMS = {
  decor_ech_hoa_sen: { name: "Ếch gốm ôm sen", w: 1, d: 1, priceXu: 1500, unlockLevel: 8 },
  decor_ga_trong: { name: "Gà trống Đông Hồ", w: 1, d: 1, priceXu: 1900, unlockLevel: 10 },
  decor_voi_gom: { name: "Đôn voi gốm hoa lam", w: 1, d: 1, priceXu: 2600, unlockLevel: 13 },
  decor_nghe_da: { name: "Nghê đá", w: 1, d: 1, priceXu: 3600, unlockLevel: 17 },
  decor_rua_doi_hac: { name: "Rùa đá đội hạc đồng", w: 1, d: 1, priceXu: 4800, unlockLevel: 20 },
  decor_trau_da: { name: "Tượng trâu và mục đồng", w: 2, d: 2, priceXu: 5600, unlockLevel: 24 },
};

export const DECOR_CONFIG = {
  cell: 1,
  /** Vùng được đặt [x0, z0, x1, z1] (m, toạ độ vườn, mép nguyên). */
  zones: [
    [2, -17, 6, -2], // giữa rào lối giữa và ruộng
    [18, -15, 21, -2], // bên phải ruộng
    [6, -17, 18, -14], // sau ruộng
    [-21, 5, -18, 17], // trái ao
    [-16, 15, -4, 17], // trước ao, sát rào ngoài
  ] as [number, number, number, number][],
  maxPlaced: 30,
  plaque: { buyXu: 500, renameXu: 100 },
  pointsPerItem: 10,
  pointsPerSet: 20,
  sets: [
    { name: "Trà chiều", codes: ["decor_ghe_cau_go", "decor_bo_am_tra", "decor_chau_bo_ket"] },
    { name: "Sân nhà", codes: ["decor_xe_phuong_hoang", "decor_den_long_giay", "decor_nha_go_cho"] },
    { name: "Khai trương", codes: [EVENT_DECOR.BANNER.code, EVENT_DECOR.GATE.code] },
    { name: "Góc nghỉ trưa", codes: ["decor_chong_tre", "decor_vong", "decor_ban_da", "decor_xich_du", "decor_ghe_bang"] },
    { name: "Nước và đá", codes: ["decor_chum_sung", "decor_non_bo", "decor_gieng", "decor_dai_phun"] },
    { name: "Sắc vườn", codes: ["decor_mai", "decor_dao", "decor_hoa_giay", "decor_gian_bau", "decor_bon_hoa", "decor_sanh"] },
    { name: "Sân quê", codes: ["decor_bu_nhin", "decor_coi_gio", "decor_chuong_chim", "decor_den_da", "decor_xe_hoa"] },
    { name: "Bên hiên", codes: ["decor_cong_tre", "decor_gian_thien_ly", "decor_choi_la", "decor_bep_cui"] },
    { name: "Đồng quê", codes: ["decor_ho_koi", "decor_cay_neu", "decor_cau_ao", "decor_ruong_bac_thang"] },
    { name: "Tượng vườn", codes: Object.keys(DECOR_V3_ITEMS) },
  ],
  items: {
    decor_chong_tre: { name: "Chõng tre", w: 2, d: 1, priceXu: 1100, unlockLevel: 5 },
    decor_vong: { name: "Võng mắc hai cọc", w: 3, d: 1, priceXu: 1600, unlockLevel: 9 },
    decor_ban_da: { name: "Bộ bàn ghế đá mài", w: 2, d: 1, priceXu: 3800, unlockLevel: 16 },
    decor_xich_du: { name: "Xích đu gỗ", w: 2, d: 2, priceXu: 4400, unlockLevel: 19 },
    decor_ghe_bang: { name: "Ghế băng công viên", w: 2, d: 1, priceXu: 1200, unlockLevel: 6 },
    decor_chum_sung: { name: "Chum sành hoa súng", w: 1, d: 1, priceXu: 550, unlockLevel: 3 },
    decor_non_bo: { name: "Hòn non bộ", w: 2, d: 1, priceXu: 5200, unlockLevel: 22 },
    decor_gieng: { name: "Giếng nhỏ có gàu", w: 2, d: 2, priceXu: 2300, unlockLevel: 13 },
    decor_dai_phun: { name: "Đài phun nước", w: 2, d: 2, priceXu: 6000, unlockLevel: 25 },
    decor_mai: { name: "Chậu mai vàng", w: 1, d: 1, priceXu: 800, unlockLevel: 8 },
    decor_dao: { name: "Chậu đào", w: 1, d: 1, priceXu: 800, unlockLevel: 7 },
    decor_hoa_giay: { name: "Chậu hoa giấy", w: 1, d: 1, priceXu: 650, unlockLevel: 4 },
    decor_gian_bau: { name: "Giàn bầu", w: 2, d: 2, priceXu: 3200, unlockLevel: 15 },
    decor_bon_hoa: { name: "Bồn hoa gạch", w: 2, d: 1, priceXu: 1400, unlockLevel: 10 },
    decor_sanh: { name: "Chậu bonsai sanh", w: 1, d: 1, priceXu: 2400, unlockLevel: 18 },
    decor_bu_nhin: { name: "Bù nhìn rơm", w: 2, d: 1, priceXu: 450, unlockLevel: 2 },
    decor_coi_gio: { name: "Cối xay gió", w: 2, d: 1, priceXu: 2100, unlockLevel: 14 },
    decor_chuong_chim: { name: "Chuồng bồ câu", w: 1, d: 1, priceXu: 1500, unlockLevel: 11 },
    decor_den_da: { name: "Đèn đá sân vườn", w: 1, d: 1, priceXu: 750, unlockLevel: 6 },
    decor_xe_hoa: { name: "Xe bò chở hoa", w: 2, d: 1, priceXu: 4600, unlockLevel: 21 },
    [EVENT_DECOR.BANNER.code]: { name: EVENT_DECOR.BANNER.name, w: 2, d: 1 },
    [EVENT_DECOR.GATE.code]: { name: EVENT_DECOR.GATE.name, w: 3, d: 1 },
    decor_xe_phuong_hoang: { name: "Xe Đạp Phượng Hoàng", w: 2, d: 1 },
    decor_chau_bo_ket: { name: "Chậu Bồ Kết", w: 1, d: 1 },
    decor_ghe_cau_go: { name: "Ghế Câu Gỗ", w: 1, d: 1 },
    decor_bo_am_tra: { name: "Bộ Ấm Trà Đất", w: 1, d: 1 },
    decor_den_long_giay: { name: "Đèn Lồng Giấy", w: 1, d: 1 },
    decor_nha_go_cho: { name: "Nhà Gỗ Cho Chó", w: 2, d: 1 },
    ...DECOR_V2_ITEMS,
    ...DECOR_V3_ITEMS,
  } as Record<string, DecorItem>,
};

// Món nhiệm vụ và sự kiện vẫn chỉ nhận qua nguồn thưởng cũ.
export const DECOR_OFFERS = Object.fromEntries(
  Object.entries(DECOR_CONFIG.items).flatMap(([code, item]) =>
    item.priceXu && item.unlockLevel
      ? [[code, {
          id: code, itemCode: code, name: item.name, itemType: "MATERIAL" as const,
          currency: "GOLD" as const, price: item.priceXu, unlockLevel: item.unlockLevel, isActive: true,
        }] as const]
      : [],
  ),
);

export type DecorRect = [number, number, number, number];

/** Hình chữ nhật món chiếm khi góc ô (x, z) và xoay rot (0–3, mỗi bậc 90°). */
export function decorRect(item: Pick<DecorItem,"w"|"d">, x: number, z: number, rot: number): DecorRect {
  const [w, d] = rot % 2 ? [item.d, item.w] : [item.w, item.d];
  return [x, z, x + w, z + d];
}

const overlap = (a: DecorRect, b: DecorRect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** null = đặt được; ngược lại là lý do. `others`: hình các món đã đặt (trừ chính món đang dời). */
export function decorPlaceError(rect: DecorRect, others: DecorRect[], cfg = DECOR_CONFIG): string | null {
  if (rect.some((v) => !Number.isInteger(v))) return "Vị trí phải nằm đúng ô lưới";
  const inZone = cfg.zones.some((z) => rect[0] >= z[0] && rect[1] >= z[1] && rect[2] <= z[2] && rect[3] <= z[3]);
  if (!inZone) return "Chỗ này không đặt được đồ trang trí";
  if (others.some((o) => overlap(rect, o))) return "Chỗ này đã có đồ khác";
  return null;
}
