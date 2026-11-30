import {
  FISHING_CONFIG,
  JOBS_CONFIG,
  PD16_SIMULATION_CONFIG,
  STARTING_STATE,
  getRequiredXpForLevel,
} from "@avoria/game-config";

import {
  BICYCLE,
  CONFIG,
  PROFILES,
  SIM_DAYS,
  SIM_SEED,
  TARGET,
} from "./scenario";
import { simulate } from "./simulation";

type Result = ReturnType<typeof simulate>;
const xu = (value: number) => value.toLocaleString("vi-VN");
const total = (values: Record<string, number>) =>
  Object.values(values).reduce((sum, value) => sum + value, 0);
const within = (value: number | null, bounds: readonly [number, number]) =>
  value !== null && value >= bounds[0] && value <= bounds[1];
const verdict = (pass: boolean) => (pass ? "Đạt" : "Không đạt");
const display = (value: number | null) => (value === null ? "—" : xu(value));
const surplus = (result: Result) => total(result.earned) - total(result.spent);

function checks(results: Result[]) {
  const [, normal, hardcore] = results;
  return {
    normalDays: within(normal!.level20Day, TARGET.normalDays),
    normalSurplus: within(surplus(normal!), TARGET.normalSurplus),
    hardcoreLead:
      hardcore!.level20Day !== null &&
      normal!.level20Day !== null &&
      normal!.level20Day - hardcore!.level20Day >= TARGET.hardcoreLeadDays,
  };
}

function summary(results: Result[]) {
  const target = checks(results);
  const statuses = [
    "Không có ngưỡng",
    `Lv 20: ${verdict(target.normalDays)} · Số dư thuần: ${verdict(target.normalSurplus)}`,
    `Sớm hơn Normal: ${verdict(target.hardcoreLead)}`,
  ];
  return [
    "| Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Dư Xu thuần | Ví cuối ngày đạt Lv 20 | Ví ngày 30 | So với mục tiêu |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
    ...results.map(
      (result, index) =>
        `| ${result.name} | ${display(result.level20Day)} | ${xu(total(result.earned))} | ${xu(total(result.spent))} | ${xu(surplus(result))} | ${display(result.level20Balance)} | ${xu(result.balance)} | ${statuses[index]} |`,
    ),
  ].join("\n");
}

function timeline(results: Result[]) {
  return [
    "| Ngày | Casual Lv / XP / Ví / Story | Normal Lv / XP / Ví / Story | Hardcore Lv / XP / Ví / Story |",
    "| ---: | ---: | ---: | ---: | ---: |",
    ...results[0]!.days.map(
      ({ day }, index) =>
        `| ${day} | ${results
          .map((result) => {
            const entry = result.days[index]!;
            return `Lv ${entry.level} / ${xu(entry.xp)} / ${xu(entry.balance)} / ${entry.story}`;
          })
          .join(" | ")} |`,
    ),
  ].join("\n");
}

function breakdown(
  results: Result[],
  ledger: "earned" | "spent" | "xpSources",
) {
  const names = [
    ...new Set(results.flatMap((result) => Object.keys(result[ledger]))),
  ].sort();
  return [
    "| Hạng mục | Casual | Normal | Hardcore |",
    "| --- | ---: | ---: | ---: |",
    ...names.map(
      (name) =>
        `| ${name} | ${results.map((result) => xu(result[ledger][name] ?? 0)).join(" | ")} |`,
    ),
  ].join("\n");
}

function foodAndActivities(results: Result[]) {
  return [
    "| Archetype | TL món tự nấu | TL Tiệm tiện lợi | TL nông sản sống | Đỉnh TL ăn/ngày | Đơn thường | Đơn VIP | XP giúp vườn | Xu làm thêm |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...results.map((result) => {
      const sum = (
        key:
          | "cookedEnergy"
          | "shopEnergy"
          | "rawEnergy"
          | "normalOrders"
          | "vipOrders"
          | "helpXp",
      ) => result.days.reduce((sum, day) => sum + day[key], 0);
      return `| ${result.name} | ${xu(sum("cookedEnergy"))} | ${xu(sum("shopEnergy"))} | ${xu(sum("rawEnergy"))} | ${Math.max(...result.days.map((day) => day.foodEnergy))} | ${sum("normalOrders")} | ${sum("vipOrders")} | ${xu(sum("helpXp"))} | ${xu(result.earned["Làm thêm"] ?? 0)} |`;
    }),
  ].join("\n");
}

function recommendations(results: Result[]) {
  const target = checks(results);
  const normal = results[1]!;
  const advice: string[] = [];
  if (!target.normalDays) {
    const fast =
      normal.level20Day !== null && normal.level20Day < TARGET.normalDays[0];
    const crops = Object.values(CONFIG.crops).filter(
      (crop) =>
        crop.unlockLevel > CONFIG.orders.unlockLevel &&
        crop.unlockLevel < TARGET.level,
    );
    advice.push(
      `- Tiến độ Normal ${fast ? "nhanh hơn" : "chậm hơn"} mục tiêu. Trong Admin thử ${fast ? "giảm" : "tăng"} 10% \`crops.*.xpReward\` ở nhóm Lv ${Math.min(...crops.map((crop) => crop.unlockLevel))}–${Math.max(...crops.map((crop) => crop.unlockLevel))}, giữ giá bán trong lần thử đầu để đo riêng ảnh hưởng của XP. Chạy lại ba archetype trước khi publish.`,
    );
  }
  if (!target.normalSurplus) {
    const high = surplus(normal) > TARGET.normalSurplus[1];
    const gap = high
      ? surplus(normal) - TARGET.normalSurplus[1]
      : TARGET.normalSurplus[0] - surplus(normal);
    const cropRevenue = normal.earned["Nông sản"] ?? 0;
    advice.push(
      `- Dư Xu Normal lệch ${xu(gap)} Xu so với biên gần nhất. Bán nông sản trực tiếp góp ${xu(cropRevenue)} Xu trong 30 ngày. Thử ${high ? "giảm" : "tăng"} 10% \`crops.*.sellXuPerUnit\` cho cây Lv 16–20, rồi chạy lại cả ba archetype để đo ảnh hưởng lên bán NPC và đơn hàng. Chạy riêng một lượt với giá cây giữ nguyên và điều chỉnh \`orders.xuMultiplier\` ${high ? "từ cấu hình hiện tại về gần 1,0" : "lên 10%"} để đo đòn bẩy tiền thưởng đơn.`,
    );
    if (
      high &&
      normal.level20Balance !== null &&
      normal.level20Balance < TARGET.normalSurplus[0]
    )
      advice.push(
        `- Normal còn ${xu(normal.level20Balance)} Xu cuối ngày đạt Lv 20 và tăng thêm ${xu(normal.balance - normal.level20Balance)} Xu tới ngày 30. Giữ giá nâng nhà và mở ô đầu game trong lượt thử đầu để tránh siết thêm vốn tận dụng bếp. Nếu lần thử giảm giá cây cuối P1 vẫn còn dư lớn, cần PO duyệt một sink lặp lại sau Lv 20 với mục tiêu thu hẹp chênh lệch đã đo, rồi chạy lại simulator trước khi publish.`,
      );
  }
  if (!target.hardcoreLead)
    advice.push(
      "- Chưa thấy chênh lệch tiến độ đủ rõ. Thử thay đổi nhóm cây ngắn qua `crops.*.growSeconds`, rồi đo lại mức hưởng lợi theo số phiên và kiểm tra trần Thể lực từ ăn.",
    );
  return advice.length
    ? advice.join("\n")
    : "Các mục tiêu baseline đạt trong lần chạy này.";
}

export function renderReport() {
  const baseline = PROFILES.map((profile) => simulate(profile));
  const pd16 = PROFILES.map((profile) =>
    simulate(profile, { pd16Bicycle: true }),
  );
  const xp20 = Array.from(
    { length: TARGET.level - STARTING_STATE.LEVEL },
    (_, index) => getRequiredXpForLevel(index + STARTING_STATE.LEVEL),
  ).reduce((a, b) => a + b, 0);
  const storyXp = CONFIG.quest.story.reduce(
    (sum, quest) => sum + quest.rewardXp,
    0,
  );
  const storyXu = CONFIG.quest.story.reduce(
    (sum, quest) => sum + quest.rewardXu,
    0,
  );
  const schedule = PROFILES.map(
    (profile) =>
      `${profile.name} ${profile.sessions.reduce((sum, session) => sum + session.minutes, 0)} phút/${profile.sessions.length} phiên`,
  ).join(", ");
  const fishingEv =
    FISHING_CONFIG.common.reduce(
      (sum, fish) => sum + fish.chance * fish.sellXu,
      0,
    ) +
    (1 -
      FISHING_CONFIG.junkChance -
      FISHING_CONFIG.common.reduce((sum, fish) => sum + fish.chance, 0)) *
      FISHING_CONFIG.rareDefault.sellXu;

  return `# SIM-003 · Mô phỏng kinh tế v3

Phase P1 · Chạy ${SIM_DAYS} ngày, seed \`${SIM_SEED}\`. [ADR-041 / PD-16](https://app.notion.com/p/414c49753825819eb965d7f3989fec9c) · [Notion 27 mục L](https://app.notion.com/p/415c49753825815fba9cd72f8c7b6845)

## Kết luận

Baseline kiểm Normal đạt Lv ${TARGET.level} trong ${TARGET.normalDays.join("–")} ngày, dư thuần ${TARGET.normalSurplus.map(xu).join("–")} Xu sau ${SIM_DAYS} ngày và Hardcore về đích sớm hơn Normal ít nhất ${TARGET.hardcoreLeadDays} ngày. Dư thuần là tổng thu trừ tổng chi; số dư ví cộng thêm ${STARTING_STATE.GOLD} Xu khởi tạo.

${summary(baseline)}

## Kịch bản PD-16 với xe đạp ${PD16_SIMULATION_CONFIG.bicyclePriceXu} Xu

Baseline dùng giá ${BICYCLE.priceXu} Xu từ domain vehicles. Kịch bản này đặt giá mua xe đạp theo PD-16, dùng cùng seed và chính sách chơi để đo cả tác động của việc thiếu vốn sớm.

${summary(pd16)}

Thay đổi dư Xu thuần so với baseline: ${pd16.map((result, index) => `${result.name} ${xu(surplus(result) - surplus(baseline[index]!))} Xu`).join(", ")}.

## Mốc hằng ngày của baseline

XP là tổng XP đã nhận. Story là số bước đã nhận thưởng.

${timeline(baseline)}

## Thu Xu theo nguồn

Chợ Trời P2P là tiền chuyển từ người mua tới người bán. Phí Chợ Trời là phần Xu rời khỏi nền kinh tế.

${breakdown(baseline, "earned")}

## Chi Xu theo nguồn

${breakdown(baseline, "spent")}

## XP theo nguồn

${breakdown(baseline, "xpSources")}

## ADR-031 và mức sử dụng các hệ thống

${foodAndActivities(baseline)}

- Mốc Lv ${TARGET.level} cần ${xu(xp20)} XP. Tổng thưởng config của chuỗi story là ${xu(storyXp)} XP và ${xu(storyXu)} Xu. Story trong mô phỏng đòi giao vật phẩm và hoàn thành mục tiêu theo thứ tự. Thao tác nói chuyện, ngồi ghế và mở nhật ký được tính theo phút chơi ở mức gần đúng.
- Thể lực ăn được cắt theo trần ${CONFIG.food.dailyCap} TL/ngày và tiêu hóa ${CONFIG.food.digestSecondsPerPoint} giây/TL. Tiệm tiện lợi tối đa ${CONFIG.shop.mealsDailyLimit} bữa/ngày. Món tự nấu dùng hàng trong kho, sau khi giữ phần dành cho đơn VIP. Buff và trần món mua từ quán người chơi chưa có số được chốt trong config P1.
- Câu cá dùng bảng xác suất theo giờ Việt Nam và mua từng gói mồi. EV cá ngoài giờ hiếm xấp xỉ ${fishingEv.toFixed(1)} Xu/lượt trước tiền mồi. Làm thêm mô hình hóa nghề phụ quán theo thời lượng ca, trần ${JOBS_CONFIG.dailyXuCap} Xu/ngày và 0 XP.
- Lịch phiên cố định theo giờ Việt Nam gồm ${schedule}. Tỷ trọng thời gian làm ruộng, số lượt giúp vườn/câu/làm thêm và nhịp mở ô là giả định hành vi, có thể xem trong \`scenario.ts\`. Mô hình giả định đủ vườn bạn cho trần giúp vườn và thu phí Thể lực mỗi lượt theo config chăm sóc.
- Mô hình giả định bán thành công tối đa một lô P2P mỗi ngày ở giá sàn. Cây trồng dùng thời gian khô, sâu/cỏ và héo theo config. Mỗi loài có một con đang nuôi và chuồng chung dùng một máng. Mô hình giản lược sức chứa túi, nghỉ ghế, nhu cầu No bụng/Tâm trạng và các hoạt động ngoài phạm vi SIM-003.

## Đề xuất kiểm lại trong Admin

${recommendations(baseline)}
`;
}
