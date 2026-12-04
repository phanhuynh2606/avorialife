import { SUPPORT_CATEGORIES, SUPPORT_STATUSES } from "@avoria/contracts";
import { expect, it } from "vitest";
import { SUPPORT_CATEGORY_LABELS, SUPPORT_STATUS_LABELS } from "./constants";

it("hiển thị nhãn tiếng Việt cho mọi loại và trạng thái phiếu hỗ trợ", () => {
  expect(
    SUPPORT_CATEGORIES.map((category) => SUPPORT_CATEGORY_LABELS[category]),
  ).toEqual(["Mất đồ/tiền", "Lỗi", "Tài khoản", "Khác"]);
  expect(
    SUPPORT_STATUSES.map((status) => SUPPORT_STATUS_LABELS[status]),
  ).toEqual(["Mới", "Đang xử lý", "Đã xong"]);
});
