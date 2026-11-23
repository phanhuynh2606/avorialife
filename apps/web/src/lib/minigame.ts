import type { SeatView } from "@avoria/contracts";

/**
 * Gợi ý nước đi / xác suất chỉ bật khi bàn có dưới 2 người thật (chơi với Bot), để không thành công cụ
 * ăn gian giữa người với người. shortcut: chỉ ẩn ở client; khi có gợi ý tính ở server thì phải chặn cả ở hub.
 */
export const hintsAllowed = (seats: SeatView[]) => seats.filter((s) => s.kind === "human").length < 2;
