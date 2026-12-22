import { z } from "zod";
import { NGOC_SON } from "./hanoi-landmark-layout";
import { toHanoiWorld } from "./hanoi-world";
import type { Point } from "./hanoi-walk";

/** Bia thuyết minh Đền Ngọc Sơn (chỉ hiển thị): đúng sử liệu, giọng trung tính, không thêm năm hay chi tiết khác. */
export const NGOC_SON_PLAQUE = [
  "Đền Ngọc Sơn nằm trên đảo Ngọc, giữa hồ Hoàn Kiếm.",
  "Đền thờ Văn Xương Đế Quân và Đức Thánh Trần (Trần Hưng Đạo).",
  "Năm 1865, Nguyễn Văn Siêu chủ trì tu bổ đền, dựng Tháp Bút, Đài Nghiên và cầu Thê Húc.",
  "Cầu Thê Húc sơn đỏ nối bờ hồ với đảo Ngọc.",
] as const;

/** Tục ngữ, ca dao Việt khích lệ cho lời chúc Đền Ngọc Sơn; câu phổ biến, giữ nguyên chữ. */
export const TEMPLE_BLESSINGS = [
  "Có công mài sắt, có ngày nên kim.",
  "Kiến tha lâu cũng đầy tổ.",
  "Nước chảy đá mòn.",
  "Cần cù bù thông minh.",
  "Đi một ngày đàng, học một sàng khôn.",
  "Muốn biết phải hỏi, muốn giỏi phải học.",
  "Học thầy không tày học bạn.",
  "Tiên học lễ, hậu học văn.",
  "Thất bại là mẹ thành công.",
  "Chậm mà chắc.",
  "Dục tốc bất đạt.",
  "Một cây làm chẳng nên non, ba cây chụm lại nên hòn núi cao.",
  "Lá lành đùm lá rách.",
  "Thương người như thể thương thân.",
  "Ở hiền gặp lành.",
  "Uống nước nhớ nguồn.",
  "Ăn quả nhớ kẻ trồng cây.",
  "Trời sinh voi, trời sinh cỏ.",
  "Cây ngay sợ gì chết đứng.",
  "Cầu được ước thấy.",
] as const;

export const NGOC_SON_TEMPLE = z
  .object({
    /** Bán kính đứng tính từ tâm đền để hiện 4 tương tác; server kiểm lại cùng bán kính. */
    radius: z.number().int().positive(),
    bellCooldownSeconds: z.number().int().positive(),
    blessingEnergy: z.number().int().positive(),
  })
  .parse({ radius: 18, bellCooldownSeconds: 15, blessingEnergy: 10 });

/** Tâm đền theo tọa độ thế giới của người chơi (NGOC_SON nằm trong hệ bản đồ Hà Nội). */
export const NGOC_SON_TEMPLE_AT = toHanoiWorld(NGOC_SON);

export function nearNgocSonTemple(p: Point): boolean {
  return (
    Math.hypot(p.x - NGOC_SON_TEMPLE_AT.x, p.y - NGOC_SON_TEMPLE_AT.y) <=
    NGOC_SON_TEMPLE.radius
  );
}
