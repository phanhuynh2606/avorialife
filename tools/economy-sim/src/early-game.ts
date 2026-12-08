import {
  FISHING_CONFIG,
  HOUR_MS,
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

export function renderProgression() {
  const targetLevel = 30;
  const maxDays = 365;
  const profiles = [
    { base: PROFILES[1]!, name: "Thường", hours: [1, 2], starts: [8, 20] },
    { base: PROFILES[2]!, name: "Cày", hours: [6, 8], starts: [6, 10, 15, 20] },
  ];
  const rows = profiles.flatMap(({ base, name, hours, starts }) =>
    hours.flatMap((dailyHours) => {
      const sessions = starts.map((hour) => ({
        hour,
        minutes: (60 * dailyHours) / starts.length,
      }));
      const { milestones } = simulate(
        { ...base, name, sessions },
        { earlyGame: true, showroom: false, targetLevel, maxDays },
      );
      return (
        [
          [1, 10],
          [10, 18],
          [18, 30],
        ] as const
      ).map(([from, to]) => {
        const needed = Array.from({ length: to - from }, (_, index) =>
          getRequiredXpForLevel(from + index),
        ).reduce((a, b) => a + b, 0);
        const start = milestones.get(from);
        const end = milestones.get(to);
        const prefix = `| ${name} | ${dailyHours} | ${from} → ${to} | ${int.format(needed)} |`;
        if (!end) return `${prefix} — | — | Chưa đạt sau ${maxDays} ngày | — |`;
        const animals = Object.values(CONFIG.livestock).flatMap((animal) =>
          animal ? [animal.name] : [],
        );
        const sources = [
          ["Cây trồng", ["Thu hoạch"]],
          ["Vật nuôi", animals],
          ["Bếp", ["Nấu ăn"]],
          ["Làm thêm", ["Làm thêm"]],
          ["Crab", ["Shipper Đạp"]],
          ["Cốt truyện", ["Cốt truyện"]],
        ] as const;
        const diff = (key: string) =>
          (end.xp[key] ?? 0) - (start?.xp[key] ?? 0);
        const other = Object.keys(end.xp).filter(
          (key) =>
            !sources.some(([, keys]) => keys.some((source) => source === key)),
        );
        const breakdown = [...sources, ["Khác", other] as const]
          .map(
            ([label, keys]) =>
              `${label} ${int.format(keys.reduce((sum, key) => sum + diff(key), 0))}`,
          )
          .join(" · ");
        return `${prefix} ${one.format((end.activeMs - (start?.activeMs ?? 0)) / HOUR_MS)} | ${one.format((end.playedMs - (start?.playedMs ?? 0)) / HOUR_MS)} | ${one.format((end.elapsedMs - (start?.elapsedMs ?? 0)) / (24 * HOUR_MS))} | ${breakdown} |`;
      });
    }),
  );
  return [
    "| Hồ sơ | Giờ/ngày | Chặng | XP yêu cầu | Giờ thao tác | Giờ trong phiên | Ngày lịch trôi qua | XP theo nguồn |",
    "| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |",
    ...rows,
  ].join("\n");
}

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
    const start = milestones.get(CONFIG.shipper.unlockLevel);
    const hit = milestones.get(10);
    if (!start || !hit || hit.playedMs <= start.playedMs) return [];
    const earned = (key: string) =>
      (hit.earned[key] ?? 0) - (start.earned[key] ?? 0);
    const spent = (key: string) =>
      (hit.spent[key] ?? 0) - (start.spent[key] ?? 0);
    const rate = (xu: number) =>
      xu / ((hit.playedMs - start.playedMs) / HOUR_MS);
    return [
      {
        name: profile.name,
        farm: rate(
          earned("Nông sản") +
            earned("Đơn thường") +
            earned("Hoàn giá hàng Shipper") -
            spent("Hạt giống"),
        ),
        cook: rate(earned("Món nấu")),
        fish: rate(earned("Câu cá") - spent("Mồi câu")),
        shipper: rate(earned("Shipper Đạp") - spent("Đăng ký Shipper")),
        jobs: rate(earned("Làm thêm")),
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

## Xu mỗi giờ chơi từ cấp ${CONFIG.shipper.unlockLevel} đến cấp 10

Mẫu số là số giờ chơi giữa hai mốc cấp. Trồng trọt gồm bán nông sản, đơn trang trại và hoàn giá nông sản từ Shipper, đã trừ hạt giống. Nấu ăn ghi tiền bán món, chưa trừ nguyên liệu. Câu cá đã trừ tiền mua mồi. Shipper tính cước và thưởng M1–M3 sau phí đăng ký. Tiền bán Chợ Trời sau phí tính vào nguồn tạo hàng. Điểm danh và thưởng nhiệm vụ khác nằm ngoài bảng.

| Hồ sơ | Trồng trọt | Nấu ăn | Câu cá | Shipper Đạp | Làm thêm |
| --- | ---: | ---: | ---: | ---: | ---: |
${sourceRows.join("\n")}

${xpRows.join("\n")}

## Cân bằng và giới hạn

${balanceWarnings.join("\n")}
- Câu cá thường có kỳ vọng ${one.format(fishNet)} Xu ròng/lượt nếu bán được cá. Với ${ACTION_MS / SECOND_MS} giây thao tác ngoài thời gian chờ phao, trần lý thuyết là ${int.format(fishHourly)} Xu/giờ và từ cấp ${fish.unlockLevel} lên 10 chỉ bằng câu mất khoảng ${int.format(fishSoloMinutes)} phút câu liên tục trước giới hạn Thể lực, di chuyển và kéo hụt. Đây là kịch bản dễ vượt nhịp trồng trọt nhất. Đo tỷ lệ kéo thành công và hiệu suất hồi Thể lực trước khi cân chỉnh thêm.
- Người chơi nhận xe đạp giá ${BICYCLE.priceXu} Xu ở cấp ${BICYCLE.unlockLevel} và trả ${CONFIG.shipper.registrationFeeXu} Xu khi đăng ký. Số dư khi vừa lên cấp ${BICYCLE.unlockLevel} là ${balances}. Mô phỏng tối đa một chuyến thành công mỗi phiên, dùng các tuyến M1–M3 thật, giả định các chuyến M3 đều đạt sao và kết ca có lãi sau chuyến M3 cuối cùng. Đơn thường sau đó giao nông sản có sẵn, giả định thêm 90 giây tiếp cận và thao tác cho mỗi chuyến.
- Mô hình giả định hoàn thành ca dọn rác trong toàn bộ thời gian ca, kéo cá đúng lúc và còn người mua ở Chợ Trời. Cần đo thời gian, tỷ trọng XP và số Xu từ cá bằng telemetry trước khi cân chỉnh thêm.
`;
}
