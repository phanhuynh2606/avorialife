import type { GameplayConfig } from "./config";
import { FISHING_CONFIG } from "./fishing";
import { JOBS_CONFIG } from "./jobs";
import { SHIPPER_CLASS, shipperUnlockLevel } from "./shipper";

// Kịch bản FTUE theo Notion 28.2 §3; mỗi phần tử là một lượt thoại tối đa hai câu.
export const TUTORIAL_DIALOG = {
  letter: ["Con à, ông nội để lại cho con căn nhà với mảnh vườn. Cây khế vẫn còn đó.", "Về đi con. — Bà Tư"],
  gate: ["Trời đất, lớn quá bà nhận không ra! Vườn ông con bỏ lâu rồi, mà đất còn tốt lắm."],
  tut_plant: ["Dùng W A S D (điện thoại thì kéo cần điều khiển) để đi, kéo chuột để xoay camera. Lại gần ô đất bấm phím E cũng được.", "Bà để sẵn mấy hạt lúa mì trong túi con đó. Bấm vào ô đất, chọn hạt mà gieo."],
  tut_care: ["Một ô thì ăn thua gì con. Gieo kín mấy ô kia đi, lúa mì chín nhanh lắm, khỏi tưới.", "Cây trồng lâu ngày mới khô đất, lúc đó bấm vào ô mà tưới."],
  wait: ["Trong lúc chờ lúa chín, con xem gợi ý ở thẻ Tân thủ nhé. Khi lúa chín, bấm vào thẻ để tới ô cần gặt."],
  tut_harvest: ["Chín rồi đó! Gặt đi con.", "Mỗi lần gặt là thêm kinh nghiệm."],
  tut_sell: ["Alo, Tín thu mua đây. Có lúa hả?", "Bán bao nhiêu anh lấy bấy nhiêu, trả tiền liền."],
  // Câu mở khoá cấp sau ghép từ LEVEL_MILESTONES lúc hiện (TutorialOverlay), không viết cứng
  levelup: ["Lên cấp 2 rồi đó con!"],
  // Nói sau khi xong bước tân thủ cuối, trước nút nhận thưởng
  graduate: [
    "Mỗi việc trong vườn tốn chút Thể lực (thanh ⚡ góc trên). Hết thì nghỉ một lát hoặc ăn gì đó cho lại sức.",
    "Mỗi ngày bấm nút Nhiệm vụ để làm việc ngày lấy Xu. Bấm M mở Bản đồ để ra phố, ghé tiệm, gặp hàng xóm.",
  ],
  tut_eat_city: ["Làm nãy giờ đói rồi phải không? Lên cấp rồi đó, ghé Chú Sáu mua hạt cà rốt trồng, chín thì mở túi ăn sống một củ cho lại sức.", "Còn khỏe re thì làm thêm việc vườn cho mỏi đã, no quá ăn không vô đâu con."],
} as const;

// Gợi ý ngắn 1 dòng hiện trên thẻ ghim Tân thủ khi người chơi đã đóng hộp thoại
export const TUTORIAL_HINTS: Record<string, string> = {
  tut_plant: "Bấm ô đất có mũi tên vàng → chọn Hạt Lúa Mì",
  tut_care: "Bấm thêm các ô đất trống để gieo đủ 3 ô",
  tut_harvest: "Chờ lúa chín rồi bấm vào ô có mũi tên để gặt",
  tut_sell: "Gặp Anh Tín (mũi tên vàng) hoặc bấm dấu + cạnh Xu để bán",
  tut_eat_city: "Mua hạt Cà Rốt ở Chú Sáu → trồng chín → mở Túi ăn 1 củ",
};

// Lời chào & hướng dẫn nhanh khi người chơi lần đầu đi ra phố
export const CITY_INTRO_DIALOG = [
  "Chào mừng con ra Phố Hoa Sữa! Dùng W A S D hoặc cần điều khiển trên điện thoại để đi lại quanh phố.",
  "Bấm phím M (hoặc Bản đồ góc phải) để tìm đường tới Tiệm Cô Mai ăn hồi sức, Quán Trà Đá Bà Tư nghỉ chân hay Khu Trò Chơi.",
  "Khi nào muốn về lại nông trại, con đi qua Cổng Xóm hoặc bấm nút Về vườn trên bản đồ nhé!",
] as const;

export type IdleTipConfig = Pick<GameplayConfig, "cooking" | "orders" | "shipper">;

export function idleTipEntries(config: IdleTipConfig) {
  // Việc làm thêm và câu cá dùng cùng config theo source với server.
  return [
    { level: config.cooking.unlockLevel, text: "Nấu món ở bếp củi cạnh nhà: ăn hồi sức, bán được giá hơn đồ sống" },
    { level: config.orders.unlockLevel, text: "Mở Bảng đơn hàng giao nông sản lấy Xu và kinh nghiệm" },
    { level: JOBS_CONFIG.unlockLevel, text: "Ra phố làm thêm một ca (bấm M mở Bản đồ)" },
    { level: FISHING_CONFIG.unlockLevel, text: "Ra chòi câu câu vài con cá trong lúc chờ cây" },
    { level: shipperUnlockLevel(config.shipper, SHIPPER_CLASS.BIKE), text: "Đạp xe giao đơn Shipper ngoài phố" },
  ];
}

/** Gợi ý xoay vòng mỗi phút trong các việc đã mở ở cấp hiện tại. */
export function idleTip(level: number, config: IdleTipConfig, now = Date.now()): string | undefined {
  const open = idleTipEntries(config).filter((tip) => tip.level <= level);
  return open.length ? open[Math.floor(now / 60_000) % open.length]?.text : undefined;
}

export function tutorialSpeaker(code: string) {
  return code === "tut_sell" ? "Anh Tín" : "Bà Tư";
}
