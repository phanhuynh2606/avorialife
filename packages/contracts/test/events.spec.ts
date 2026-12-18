import { describe, expect, it } from "vitest";
import {
  ApiRoutes,
  OpsScheduleEventSchema,
  OpsEventTemplatesQuery,
  EventContributeRequestSchema,
  EventRedeemRequestSchema,
} from "../src";

describe("event contracts", () => {
  it("requires the reviewed draft version and a valid template time", () => {
    const reason = "Kiểm tra lịch";
    const updatedAt = "2026-12-18T10:00:00.000Z";
    expect(OpsScheduleEventSchema.safeParse({ reason }).success).toBe(false);
    expect(OpsScheduleEventSchema.safeParse({ reason, updatedAt }).success).toBe(true);
    expect(OpsEventTemplatesQuery.safeParse({ startsAt: "tomorrow" }).success).toBe(false);
    expect(OpsEventTemplatesQuery.safeParse({ startsAt: updatedAt }).success).toBe(true);
  });

  it("defines the exact event routes and accepts only player intent", () => {
    expect(ApiRoutes.EVENTS).toEqual({
      BASE: "v1/events",
      ACTIVE: "active",
      QUEST_CLAIM: ":scheduleId/quests/claim",
      COMMUNITY_CONTRIBUTE: ":scheduleId/community/contribute",
      SHOP_REDEEM: ":scheduleId/shop/redeem",
    });
    expect(
      EventContributeRequestSchema.safeParse({
        itemCode: "crop_wheat",
        quantity: 200,
      }).success,
    ).toBe(true);
    expect(
      EventContributeRequestSchema.safeParse({
        itemCode: "crop_wheat",
        quantity: 0,
      }).success,
    ).toBe(false);
    expect(
      EventContributeRequestSchema.safeParse({
        itemCode: "crop_wheat",
        quantity: 200,
        playerId: "another",
      }).success,
    ).toBe(false);
    expect(
      EventRedeemRequestSchema.safeParse({
        offerId: "khai_truong:bucket_hat",
        price: 1,
      }).success,
    ).toBe(false);
  });
});
