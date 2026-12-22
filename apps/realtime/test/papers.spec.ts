import { WARD_RESIDENTS } from "@avoria/game-config";
import { expect, it } from "vitest";
import { dealDossier } from "../src/jobs/papers";

const NOW = Date.parse("2026-12-23T03:00:00Z");

/** Soi hồ sơ như người chơi: chỉ dùng thứ nhìn thấy trên quầy. */
function spot({ person, form, card }: ReturnType<typeof dealDossier>["dossier"]) {
  if (!form) return "no_form";
  if (!card) return "no_card";
  if (!form.signed) return "unsigned";
  if (card.expires < 2026) return "expired";
  if (form.name !== card.name) return "name";
  if (form.born !== card.born) return "born";
  if (card.photo !== person) return "photo";
}

it("chỗ sai luôn nhìn ra được từ giấy tờ, chỉ có một lỗi và khó dần theo số lượt đạt", () => {
  const seen = [0, 2, 5].map((completed) => {
    const faults = new Set<string>();
    for (let i = 0; i < 600; i++) {
      const { dossier, fault } = dealDossier(completed, NOW, Math.random);
      expect(spot(dossier)).toBe(fault);
      if (fault) faults.add(fault);
    }
    return faults.size;
  });
  expect(seen).toEqual([3, 5, 7]);
});

it("người sau khác người vừa làm", () => {
  for (const { npc } of WARD_RESIDENTS)
    for (let i = 0; i < 40; i++) expect(dealDossier(0, NOW, Math.random, npc).dossier.person).not.toBe(npc);
});
