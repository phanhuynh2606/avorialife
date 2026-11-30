import {
  FISHING_CONFIG,
  JOBS_CONFIG,
  PD16_SIMULATION_CONFIG,
  STARTING_STATE,
  VEHICLES,
  getRequiredXpForLevel,
} from "@avoria/game-config";

import {
  BICYCLE,
  CONFIG,
  PROFILES,
  SHOWROOM_VEHICLES,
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
const vehicleSpend = (result: Result) => result.spent["Mua xe"] ?? 0;

function checks(results: Result[]) {
  const [, normal, hardcore] = results;
  return {
    normalDays: within(normal!.level20Day, TARGET.normalDays),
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
    `Lv 20: ${verdict(target.normalDays)}`,
    `Sớm hơn Normal: ${verdict(target.hardcoreLead)}`,
  ];
  return [
    "| Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Ví cuối ngày đạt Lv 20 | Cấp ngày 30 | Xe đã mua (ngày) | Chi mua xe | Xu dư trước mua xe | Xu dư sau mua xe | Xe kế tiếp | So với mục tiêu |",
    "| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- | --- |",
    ...results.map((result, index) => {
      const bought = result.vehicles
        .map(({ code, day }) => `\`${code}\` (N${day})`)
        .join(", ");
      const next = SHOWROOM_VEHICLES[result.vehicles.length];
      const nextVehicle = next
        ? `\`${next[0]}\` · Lv ${next[1].unlockLevel} · ${xu(next[1].priceXu)} Xu`
        : "—";
      return `| ${result.name} | ${display(result.level20Day)} | ${xu(total(result.earned))} | ${xu(total(result.spent))} | ${display(result.level20Balance)} | ${result.days.at(-1)!.level} | ${bought || "—"} | ${xu(vehicleSpend(result))} | ${xu(result.balance + vehicleSpend(result))} | ${xu(result.balance)} | ${nextVehicle} | ${statuses[index]} |`;
    }),
  ].join("\n");
}

function referenceSummary(baseline: Result[], pd16: Result[]) {
  return [
    "| Kịch bản | Archetype | Ngày đạt Lv 20 | Tổng thu Xu | Tổng chi Xu | Dư Xu thuần | Ví cuối ngày đạt Lv 20 | Ví ngày 30 |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...[baseline, pd16].flatMap((results, index) =>
      results.map(
        (result) =>
          `| ${index === 0 ? "Baseline" : "PD-16"} | ${result.name} | ${display(result.level20Day)} | ${xu(total(result.earned))} | ${xu(total(result.spent))} | ${xu(surplus(result))} | ${display(result.level20Balance)} | ${xu(result.balance)} |`,
      ),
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
  const next = SHOWROOM_VEHICLES[normal.vehicles.length];
  if (next)
    advice.push(
      `- Giữ giá cây và thưởng đơn trong lượt kiểm tiếp theo. Đo thời gian Normal tích đủ ${xu(next[1].priceXu)} Xu cộng vốn dự phòng và đạt Lv ${next[1].unlockLevel} để mua \`${next[0]}\`. Sau đó theo dõi số dư khi người chơi đi tiếp qua các bậc Showroom trước khi đề xuất chỉnh nguồn thu.`,
    );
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
  const baselineReference = PROFILES.map((profile) =>
    simulate(profile, { showroom: false }),
  );
  const pd16Reference = PROFILES.map((profile) =>
    simulate(profile, { pd16Bicycle: true, showroom: false }),
  );
  const afterLevel20 = baseline.flatMap((result) => {
    const { level20Day, level20Balance } = result;
    if (level20Day === null || level20Balance === null) return [];
    const laterPurchases = result.vehicles.filter(
      ({ day }) => day > level20Day,
    );
    const laterSpend = laterPurchases.reduce(
      (sum, { code }) => sum + VEHICLES[code]!.priceXu,
      0,
    );
    return `- ${result.name} còn ${xu(level20Balance)} Xu cuối ngày đạt Lv ${TARGET.level}. Từ đó đến ngày ${SIM_DAYS}, ví tăng ròng ${xu(result.balance + laterSpend - level20Balance)} Xu trước khi tính chi mua xe trong giai đoạn này. Khoản mua xe sau ngày đạt mốc là ${xu(laterSpend)} Xu và ví còn ${xu(result.balance)} Xu.`;
  });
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

Tiêu chí chính là Normal đạt Lv ${TARGET.level} trong ${TARGET.normalDays.join("–")} ngày. Tiêu chí phụ là Hardcore về đích sớm hơn Normal ít nhất ${TARGET.hardcoreLeadDays} ngày. Sau mốc Lv ${TARGET.level}, đánh giá Xu tích lũy theo số bậc xe đã mua và cấp cùng giá của xe kế tiếp. Phần tiền còn lại có thể dành cho bậc Showroom tiếp theo.

Baseline dùng xe đạp Lv ${BICYCLE.unlockLevel} giá ${BICYCLE.priceXu} Xu. Mô phỏng xét mua xe trả Xu tại Tiệm xe và Showroom sau các khoản đầu tư sinh lời trong mỗi lượt, giữ lại vốn mua hạt giống cho các ô đất. Lộ trình theo giá trong config là ${SHOWROOM_VEHICLES.map(([code]) => `\`${code}\``).join(" → ")}. Xe kế tiếp phải đủ cấp và đủ giá cộng vốn dự phòng. Mỗi lần mua dùng một thao tác chuẩn. Chi phí nhiên liệu, sạc và lợi ích di chuyển nằm ngoài mô hình.

“Xu dư sau mua xe” là số dư ví thực tế ngày ${SIM_DAYS}, gồm ${STARTING_STATE.GOLD} Xu khởi tạo. “Xu dư trước mua xe” cộng lại khoản “Mua xe” vào số dư đó trong cùng lượt chạy. Bảng đối chiếu bên dưới chạy riêng với Showroom tắt để đo cả thay đổi dòng tiền do quyết định chi tiêu.

${summary(baseline)}

${afterLevel20.join("\n")}

## Kịch bản PD-16 với xe đạp ${PD16_SIMULATION_CONFIG.bicyclePriceXu} Xu

Baseline dùng giá ${BICYCLE.priceXu} Xu từ domain vehicles. Kịch bản này đặt giá mua xe đạp theo PD-16, dùng cùng seed và chính sách chơi để đo cả tác động của việc thiếu vốn sớm.

${summary(pd16)}

## Đối chiếu hai kịch bản trước khi mô hình hóa Tiệm xe và Showroom

Hai lượt đối chiếu giữ nguyên chính sách SIM-003 cũ và giá xe đạp tương ứng. Dư Xu thuần bằng tổng thu trừ tổng chi.

${referenceSummary(baselineReference, pd16Reference)}

Chênh lệch dư Xu thuần của PD-16 so với Baseline trong lượt đối chiếu là ${pd16Reference.map((result, index) => `${result.name} ${xu(surplus(result) - surplus(baselineReference[index]!))} Xu`).join(", ")}.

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
