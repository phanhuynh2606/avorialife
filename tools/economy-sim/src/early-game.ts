import {
  FISHING_CONFIG,
  HOUR_MS,
  JOBS_CONFIG,
  getRequiredXpForLevel,
} from "@avoria/game-config";

import {
  ACTION_MS,
  BICYCLE,
  CONFIG,
  MINUTE_MS,
  PROFILES,
  SECOND_MS,
} from "./scenario";
import { simulate } from "./simulation";

const int = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const one = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

export function renderEarlyGame() {
  const runs = PROFILES.map((profile) => ({
    profile,
    ...simulate(profile, { earlyGame: true, showroom: false }),
  }));
  const levelRows = Array.from({ length: 10 }, (_, index) => {
    const level = index + 1;
    const cells = runs.map(({ milestones }) => {
      if (level === 1) return "0 phút / 0 giờ";
      const hit = milestones.get(level);
      return hit
        ? `${one.format(hit.playedMs / MINUTE_MS)} phút / ${one.format(hit.elapsedMs / HOUR_MS)} giờ`
        : "Chưa đạt sau 30 ngày";
    });
    return `| ${level} | ${cells.join(" | ")} |`;
  });
  const income = runs.flatMap(({ profile, milestones }) => {
    const hit = milestones.get(10);
    if (!hit) return [];
    const { earned, spent, playedMs } = hit;
    const rate = (xu: number) => xu / (playedMs / HOUR_MS);
    return [
      {
        name: profile.name,
        farm: rate(
          (earned["Nông sản"] ?? 0) +
            (earned["Đơn thường"] ?? 0) +
            (earned["Hoàn giá hàng Shipper"] ?? 0) -
            (spent["Hạt giống"] ?? 0),
        ),
        cook: rate(earned["Món nấu"] ?? 0),
        fish: rate((earned["Câu cá"] ?? 0) - (spent["Mồi câu"] ?? 0)),
        shipper: rate(
          (earned["Shipper Đạp"] ?? 0) - (spent["Đăng ký Shipper"] ?? 0),
        ),
        jobs: rate(earned["Làm thêm"] ?? 0),
      },
    ];
  });
  const sourceRows = income.map(
    ({ name, ...sources }) =>
      `| ${name} | ${Object.values(sources)
        .map((rate) => int.format(rate))
        .join(" | ")} |`,
  );
  const balanceWarnings = income.flatMap(
    ({ name, farm, cook, fish, shipper, jobs }) =>
      Object.entries({
        "Nấu ăn": cook,
        "Câu cá": fish,
        "Shipper Đạp": shipper,
        "Làm thêm": jobs,
      })
        .filter(([, rate]) => rate > farm)
        .map(
          ([source, rate]) =>
            `- ${source} ở hồ sơ ${name} kiếm ${int.format(rate)} Xu/giờ chơi, cao hơn trồng trọt (${int.format(farm)} Xu/giờ).`,
        ),
  );
  const xpRows = runs.flatMap(({ profile, milestones }) => {
    const hit = milestones.get(10);
    if (!hit) return [];
    const { xp, playedMs } = hit;
    const ranked = Object.entries(xp)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 4);
    return [
      `- ${profile.name} đạt cấp 10 sau ${one.format(playedMs / MINUTE_MS)} phút chơi. Các nguồn XP lớn nhất là ${ranked.map(([name, value]) => `${name} (${int.format(value)})`).join(", ")}.`,
    ];
  });
  const fish = FISHING_CONFIG;
  const chanceSum = fish.common.reduce((total, item) => total + item.chance, 0);
  const fishNet =
    ((1 - fish.junkChance) *
      fish.common.reduce(
        (total, item) => total + item.chance * item.sellXu,
        0,
      )) /
      chanceSum -
    fish.bait.packPriceXu / fish.bait.packSize;
  const fishHourly =
    (fishNet * HOUR_MS) / ((fish.biteMinMs + fish.biteMaxMs) / 2 + ACTION_MS);
  const fishXp =
    ((1 - fish.junkChance) *
      fish.common.reduce((total, item) => total + item.chance * item.xp, 0)) /
    chanceSum;
  const xp4to10 = Array.from({ length: 10 - fish.unlockLevel }, (_, i) =>
    getRequiredXpForLevel(i + fish.unlockLevel),
  ).reduce((total, next) => total + next, 0);
  const fishSoloMinutes =
    ((xp4to10 / fishXp) * ((fish.biteMinMs + fish.biteMaxMs) / 2 + ACTION_MS)) /
    MINUTE_MS;
  const balances = runs
    .map(
      ({ profile, milestones }) =>
        `${profile.name} ${int.format(milestones.get(5)?.balance ?? 0)} Xu`,
    )
    .join(", ");
  return `# Mô phỏng đầu game cấp 1–10

Chạy từ gốc repo bằng \`pnpm --filter @avoria/game-config build\` rồi \`pnpm --filter @avoria/economy-sim sim --early-game\`.

Dùng config mặc định trong checkout và seed cố định của economy-sim. “Phút” là thời gian chơi cộng dồn, “giờ” là thời gian thực kể từ lần vào game đầu tiên, gồm cả khoảng nghỉ giữa các phiên. Ba hồ sơ chơi giữ lịch Casual, Normal và Hardcore của mô phỏng hiện có.

| Cấp | Casual | Normal | Hardcore |
| ---: | ---: | ---: | ---: |
${levelRows.join("\n")}

## Xu mỗi giờ chơi trước khi đạt cấp 10

Mẫu số là tổng giờ chơi của từng hồ sơ. Trồng trọt gồm tiền bán nông sản, đơn thường của trang trại và hoàn giá nông sản từ Shipper, đã trừ tiền hạt giống. Nấu ăn ghi tiền bán món, chưa trừ giá trị nguyên liệu. Mô hình cho phép nấu thêm một phần đem bán nếu còn nguyên liệu. Câu cá trừ chi phí nguyên gói mồi đã mua. Shipper chỉ tính cước và thưởng chuyến đầu sau phí đăng ký. Dọn rác cấp ${JOBS_CONFIG.cleanup.unlockLevel} trả ${JOBS_CONFIG.cleanup.xu} Xu/ca. Tiền bán Chợ Trời sau phí tính vào nguồn tạo ra hàng. Tiền nhiệm vụ và điểm danh nằm ngoài bảng.

| Hồ sơ | Trồng trọt | Nấu ăn | Câu cá | Shipper Đạp | Làm thêm |
| --- | ---: | ---: | ---: | ---: | ---: |
${sourceRows.join("\n")}

${xpRows.join("\n")}

## Cân bằng và giới hạn

${balanceWarnings.join("\n")}
- Câu cá thường có kỳ vọng ${one.format(fishNet)} Xu ròng/lượt nếu bán được cá. Với ${ACTION_MS / SECOND_MS} giây thao tác ngoài thời gian chờ phao, trần lý thuyết là ${int.format(fishHourly)} Xu/giờ và từ cấp ${fish.unlockLevel} lên 10 chỉ bằng câu mất khoảng ${int.format(fishSoloMinutes)} phút câu liên tục trước giới hạn Thể lực, di chuyển và kéo hụt. Đây là kịch bản dễ vượt nhịp trồng trọt nhất. Đo tỷ lệ kéo thành công và hiệu suất hồi Thể lực trước khi cân chỉnh thêm.
- Người chơi nhận xe đạp giá ${BICYCLE.priceXu} Xu ở cấp ${BICYCLE.unlockLevel} và trả ${CONFIG.shipper.registrationFeeXu} Xu khi đăng ký nghề. Số dư khi vừa lên cấp ${BICYCLE.unlockLevel} trong ba lượt mô phỏng là ${balances}. Mô phỏng tối đa một chuyến thành công mỗi phiên, chỉ giao nông sản có sẵn, cộng 90 giây tiếp cận và thao tác vào thời gian chạy xe. Trần cước là ${CONFIG.shipper.bikeOrders.maxFeeXu} Xu/chuyến, chưa tính hoàn giá hàng và thưởng chuyến đầu.
- Mô hình giả định hoàn thành ca dọn rác trong toàn bộ thời gian ca, kéo cá đúng lúc và còn người mua ở Chợ Trời. Cần đo thời gian, tỷ trọng XP và số Xu từ cá bằng telemetry trước khi cân chỉnh thêm.
`;
}
