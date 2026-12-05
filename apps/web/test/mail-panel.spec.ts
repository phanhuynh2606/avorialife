import { expect, it } from "vitest";
import {
  applyMailClaims,
  countUnclaimedMail,
  type MailView,
} from "../src/components/MailPanel";

it("biên nhận POST cập nhật thẻ và số thư chưa nhận kể cả khi túi chỉ nhận được một phần", () => {
  const mail: MailView = {
    id: "first",
    kind: "SYSTEM",
    title: "Quà",
    body: "",
    claimed: false,
    expiresAt: "2026-12-06",
    createdAt: "2026-12-05",
    attachments: { xu: 10 },
  };
  const remaining = [{ code: "seed_wheat", quantity: 2 }];
  const updated = applyMailClaims(
    [mail, { ...mail, id: "second" }],
    [
      { id: "first", xu: 10, complete: true, remaining: [] },
      { id: "second", xu: 10, complete: false, remaining },
    ],
  );

  expect(updated[0]).toMatchObject({ claimed: true });
  expect(updated[1]).toMatchObject({
    claimed: false,
    attachments: { items: remaining },
  });
  expect(updated[1]?.attachments.xu).toBeUndefined();
  expect(countUnclaimedMail(updated)).toBe(1);
});
