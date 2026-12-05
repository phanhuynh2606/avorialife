import { SlotRequestSchema } from "@avoria/contracts";
import { describe, expect, it } from "vitest";

describe("Phiên bản thẻ Đơn hàng", () => {
  it("yêu cầu phiên bản cho cùng hợp đồng giao và đổi đơn", () => {
    expect(SlotRequestSchema.safeParse({ slot: 0 }).success).toBe(false);
    expect(SlotRequestSchema.safeParse({ slot: 0, version: "" }).success).toBe(
      false,
    );
    expect(SlotRequestSchema.parse({ slot: 0, version: "daily-id:1" })).toEqual(
      {
        slot: 0,
        version: "daily-id:1",
      },
    );
  });
});
