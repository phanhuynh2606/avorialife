import { idleTipEntries, type IdleTipConfig } from "./tutorial";

const PLACE_TIPS = {
  farm: "Chạm vào ô đất để xem ô đang trống hay cây đang lớn.",
  city: "Mở Bản đồ để tìm cửa tiệm và nhà hàng xóm.",
  interior: "Khi muốn ra phố, hãy tìm lối ra của căn phòng.",
};

// Chuyện kể lấy từ lời thoại cốt truyện và thư mở đầu của Bà Tư.
const TOWN_STORIES = [
  "Ở phố Hoa Sữa, ông Hai trồng được gì cũng chia cho hàng xóm.",
  "Bà Tư vẫn nhớ mùi bánh mì ông Hai nướng trong bếp củi sau nhà.",
  "Ông Năm và ông Hai từng ngồi câu ở Bến Sen đến tối.",
];

interface LoadingTipsInput {
  place?: keyof typeof PLACE_TIPS;
  level?: number;
  config?: IdleTipConfig;
  task?: { name: string; npc?: string };
}

export function loadingTips({
  place,
  level,
  config,
  task,
}: LoadingTipsInput): string[] {
  const tips: string[] = [];
  if (task)
    tips.push(
      `Việc đang làm · ${task.npc ? `${task.npc} giao: ` : ""}${task.name}`,
    );
  if (place) tips.push(PLACE_TIPS[place]);
  if (config && level !== undefined) {
    for (const tip of idleTipEntries(config)) {
      if (tip.level === level) tips.push(`Mới mở ở Cấp ${level} · ${tip.text}`);
    }
  }
  return [...tips, ...TOWN_STORIES];
}
