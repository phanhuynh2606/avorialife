import { expect, it } from "vitest";
import { childSchema, fieldKind, objectKeys, schemaOf } from "../src/lib/config-schema";

it("bảng nhiệm vụ lấy cột từ schema: có rewardXp/rewardXu dù dữ liệu chưa có", () => {
  const row = childSchema(childSchema(schemaOf("quest"), "tutorial"), "0");
  expect(objectKeys(row)).toEqual(expect.arrayContaining(["code", "rewardXp", "rewardXu"]));
  expect(fieldKind(childSchema(row, "rewardXp"))).toBe("number");
  expect(fieldKind(childSchema(schemaOf("quest"), "dailyQuestBaseXu"))).toBe("number");
});
