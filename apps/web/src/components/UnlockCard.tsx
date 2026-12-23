"use client";

import React, { useEffect } from "react";
import { playSound } from "@avoria/game-client/audio";
import { FURNITURE, DECOR_CONFIG, CROPS_CONFIG, MINIGAME_QUEST_GUIDE, NEEDS_CONFIG, VEHICLES, VEHICLE_SHOP_POI, getLevelMilestone } from "@avoria/game-config";
import type { IconName } from "./icons";

// Chưa làm (Ao cá, Làm thêm, ô lưu bộ đồ) thì không khai ở đây để thẻ không hứa suông.
// Tên hiển thị cho mã tính năng trong LEVEL_MILESTONES ; hud = nút cần bấm để dùng. Mã không có ở đây thì không báo.
const FEATURE: Record<string, { label: string; hud?: IconName }> = {
  fertilizer_basic: { label: "Phân bón thường ở tiệm Chú Sáu", hud: "shop" },
  order_board: { label: "Bảng đơn hàng", hud: "orders" },
  visit_help_farm: { label: "Thăm và giúp vườn bạn bè", hud: "friends" },
  friends: { label: "Kết bạn", hud: "friends" },
  gifts: { label: "Quà tặng", hud: "gifts" },
  starfruit_tree: { label: "Cây khế của ông" },
  batch_actions: { label: "Làm nhanh cả vườn" },
  bicycle: { label: "Nhận xe đạp miễn phí ở cửa hàng Chú Bảy. Mở Điện thoại → Lán Xe để tìm đường.", hud: "phone" },
  tailor_shop: { label: "Tiệm may Chị Lan", hud: "phone" },
  chicken_duck_coop_tier1: { label: "Chuồng gà: bấm vào chuồng góc vườn để dựng chuồng, mua gà con và thức ăn ngay trong đó" },
  flea_market_4_stalls: { label: "Chợ trời (4 sạp)", hud: "market" },
  guard_dog_tier1: { label: "Chó giữ vườn" },
  house_tier2: { label: "Nâng nhà cấp 2: bấm vào nhà trong vườn" },
  home_chest_40: { label: "Nhà kho 40 ô khi xây xong nhà cấp 2" },
  chicken_coop_tier2: { label: "Chuồng gà bậc 2" },
  fertilizer_premium: { label: "Phân bón cao cấp", hud: "shop" },
  steal_crops: { label: "Vặt trộm vườn bạn", hud: "friends" },
  cow_barn_tier1: { label: "Chuồng bò: bấm vào chuồng trong vườn để dựng chuồng, mua con giống và thức ăn" },
  park_bench_rest: { label: "Ghế đá nghỉ chân ngoài phố", hud: "phone" },
  pig_pen_tier1: { label: "Chuồng heo: bấm vào chuồng trong vườn để dựng chuồng, mua con giống và thức ăn" },
  cow_barn_tier2: { label: "Chuồng bò bậc 2" },
  house_tier3: { label: "Nâng nhà cấp 3: bấm vào nhà trong vườn" },
  kitchen_1_stove: { label: "Bếp củi (1 lò)", hud: "kitchen" },
  kitchen_2_stoves: { label: "Lò thứ hai khi nâng nhà lên cấp 3", hud: "kitchen" },
  home_chest_60: { label: "Nhà kho 60 ô khi xây xong nhà cấp 3" },
  apple_tree: { label: "Cây táo: bấm vào nhà rồi chọn Vườn cây" },
  flea_market_6_stalls: { label: "Chợ trời (6 sạp)", hud: "market" },
  chicken_coop_tier3: { label: "Chuồng gà bậc 3" },
  pig_pen_tier2: { label: "Chuồng heo bậc 2" },
  part_time_cleanup: { label: "Làm thêm dọn rác", hud: "phone" },
  fishing_basic: { label: "Câu cá thường ở Bến Sen", hud: "phone" },
  fishing_rare: { label: "Câu cá hiếm ở Bến Sen", hud: "phone" },
  shipper_bike: { label: "Giao hàng hạng Đạp: mở Crab trên Điện thoại", hud: "phone" },
  vip_orders: { label: "Đơn hàng VIP", hud: "orders" },
  orange_tree: { label: "Cây cam: bấm vào nhà rồi chọn Vườn cây" },
  cow_barn_tier3: { label: "Chuồng bò bậc 3" },
  guard_dog_tier2: { label: "Chó giữ vườn bậc 2" },
  golden_tree: { label: "Theo cốt truyện đến nhiệm vụ Cây Vàng, gặp Cô Hòa ở Quảng trường Bến Sen để nhận cây" },
  pig_pen_tier3: { label: "Chuồng heo bậc 3" },
  marriage_couple_farm: { label: "Kết hôn: mở Bạn bè rồi chọn Kết Hôn", hud: "friends" },
  guild_coop_farming: { label: "Lập hoặc vào Hợp tác xã: mở Điện thoại rồi chọn Hợp tác xã", hud: "phone" },
  title_rich_farmer: { label: "Danh hiệu Phú Nông khi hoàn thành nhiệm vụ Cây Vàng" },
};

/** Tính năng mở ở các cấp (from, to]; kèm nút HUD đầu tiên cần chỉ dẫn. */
export function unlocksBetween(from: number, to: number) {
  const items: { level: number; label: string; hud?: IconName }[] = [];
  for (let lv = from + 1; lv <= to; lv++) {
    // Thanh nhu cầu mở theo cấp (số mặc định; Admin đổi cấp mở thì thẻ báo lệch cấp nhưng server vẫn đúng)
    for (const piece of FURNITURE) {
      if (piece.xu && piece.level === lv) items.push({ level: lv, label: `${piece.name} trong Nhà → Nội thất` });
    }
    for (const decor of Object.values(DECOR_CONFIG.items)) {
      if (decor.unlockLevel === lv) items.push({ level: lv, label: `${decor.name} để trang trí vườn` });
    }
    if (lv === NEEDS_CONFIG.hunger.unlockLevel) items.push({ level: lv, label: "Thanh No bụng: làm việc sẽ đói, ăn để no, đói thì Thể lực hồi chậm" });
    if (lv === NEEDS_CONFIG.mood.unlockLevel) items.push({ level: lv, label: "Thanh Tâm trạng: trà đá, giúp vườn bạn… để vui, vui thì thêm XP" });
    if (lv === NEEDS_CONFIG.clean.unlockLevel) items.push({ level: lv, label: "Thanh Sạch sẽ: làm việc sẽ lấm lem, ra giếng góc sân tắm miễn phí; bẩn thì vui chậm" });
    if (lv === MINIGAME_QUEST_GUIDE.level) items.push({
      level: lv,
      label: `Nhiệm vụ ngày mini-game: chơi ở ${MINIGAME_QUEST_GUIDE.locations.map(({ label }) => label).join(" hoặc ")}`,
    });
    for (const code of getLevelMilestone(lv).unlockedFeatures)
      if (FEATURE[code]) items.push({ level: lv, ...FEATURE[code] });
    const seeds = Object.values(CROPS_CONFIG).filter((c) => c.unlockLevel === lv && !c.season).map((c) => c.name);
    if (seeds.length) items.push({ level: lv, label: `Hạt giống ${seeds.join(", ")} ở tiệm Chú Sáu`, hud: "shop" });
    // Xe đạp đã có dòng riêng (nhận miễn phí).
    for (const v of Object.values(VEHICLES))
      if (v.unlockLevel === lv && v.priceXu > 0)
        items.push({ level: lv, label: `${v.name} ở ${v.soldAt === VEHICLE_SHOP_POI.CHU_BAY ? "cửa hàng xe Chú Bảy" : "showroom Anh Khoa"}` });
  }
  return {
    items,
    hud: items.find((i) => i.hud)?.hud,
    minigameIntro: from < MINIGAME_QUEST_GUIDE.level && to >= MINIGAME_QUEST_GUIDE.level,
  };
}

/** Thẻ báo mở khoá sau khi lên cấp; dùng khung hộp thoại tân thủ cho đồng bộ. */
export function UnlockCard({ level, items, showMinigameIntro, onClose }: {
  level: number;
  items: { level: number; label: string }[];
  showMinigameIntro: boolean;
  onClose: () => void;
}) {
  useEffect(() => playSound("ui_levelup"), [level]);
  const intro = showMinigameIntro ? MINIGAME_QUEST_GUIDE : null;
  return <div className="tut-wrap">
    <section className="tut-box claim" role="dialog" aria-label={intro ? `${intro.speaker} · ${intro.title}` : `Lên cấp ${level}`}>
      <div className="tut-npc" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={intro ? `/icons/npc/${intro.npc}.webp` : "/icons/hud/mascot_be_ma.webp"} alt="" draggable={false} />
      </div>
      <div className="tut-body">
        <div className="tut-head">
          <span className="tut-name">{intro?.speaker ?? `Lên cấp ${level}!`}</span>
          <span className="tut-goal">{intro?.title ?? "Mở khoá mới"}</span>
        </div>
        {intro ? <p className="tut-text">{intro.text}</p> : (
          <ul className="unlock-list">
            {items.map((i) => <li key={`${i.level}:${i.label}`}>{i.label}{i.level !== level ? <small> · Cấp {i.level}</small> : null}</li>)}
          </ul>
        )}
        <div className="tut-foot">
          <button type="button" className="gpn-btn sm" onClick={onClose}>Đã hiểu</button>
        </div>
      </div>
    </section>
  </div>;
}
