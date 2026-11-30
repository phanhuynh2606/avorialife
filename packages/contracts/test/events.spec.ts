import { describe, expect, it } from "vitest";
import {
  ApiRoutes,
  EventContributeRequestSchema,
  EventRedeemRequestSchema,
} from "../src";

describe("event contracts", () => {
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
