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

export const HANOI_LOADING_STORIES = [
  "Tương truyền vua Lê Lợi trả gươm cho Rùa Vàng ở hồ này, từ đó hồ có tên Hoàn Kiếm.",
  "Tháp Rùa nằm trên gò đất giữa hồ, nơi rùa hay lên phơi nắng.",
  "Cầu Thê Húc dựng năm 1865. Tên cầu gợi ánh mặt trời buổi sớm đậu lại.",
  'Thân Tháp Bút khắc ba chữ "Tả Thanh Thiên", nghĩa là viết lên trời xanh.',
  "Tháp Hòa Phong bên hồ là phần còn lại của chùa Báo Ân xưa.",
  "Nhà thờ Lớn đứng trên nền đất cũ của chùa Báo Thiên, ngôi chùa có từ thời Lý.",
  "Quảng trường Đông Kinh Nghĩa Thục mang tên ngôi trường năm 1907, nơi dạy chữ Quốc ngữ miễn phí.",
  "Tên phố Tràng Tiền được cho là bắt nguồn từ một xưởng đúc tiền ngày xưa.",
] as const;

interface LoadingTipsInput {
  place?: keyof typeof PLACE_TIPS;
  level?: number;
  config?: IdleTipConfig;
  task?: { name: string; npc?: string };
  cityStoryStart?: number;
}

export function loadingTips({
  place,
  level,
  config,
  task,
  cityStoryStart = 0,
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
  if (place === "city") {
    tips.push(...HANOI_LOADING_STORIES.slice(cityStoryStart), ...HANOI_LOADING_STORIES.slice(0, cityStoryStart));
  }
  return [...tips, ...TOWN_STORIES];
}
