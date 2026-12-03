import { expect, it } from "vitest";
import {
  LICENSE_QUESTIONS,
  SHIPPER_GEAR_DIALOGUE,
  SHIPPER_INCIDENT_TEXT,
  SHIPPER_PLEDGES,
  SHIPPER_RANK_UP_DIALOGUE,
  SHIPPER_REGISTER_DIALOGUE,
  SHIPPER_REVIEW_LINES,
  SHIPPER_TUTORIAL_STEPS,
} from "../src";

it("cung cấp đủ lời thoại và câu hỏi hợp lệ cho Crab", () => {
  expect(SHIPPER_PLEDGES).toHaveLength(3);
  expect(SHIPPER_TUTORIAL_STEPS.map(({ code }) => code)).toEqual([
    "mount",
    "drive",
    "park",
    "app",
  ]);
  for (const lines of [SHIPPER_REGISTER_DIALOGUE, SHIPPER_GEAR_DIALOGUE]) {
    expect(lines.length).toBeGreaterThanOrEqual(4);
    expect(lines.length).toBeLessThanOrEqual(6);
  }
  for (const lines of Object.values(SHIPPER_RANK_UP_DIALOGUE)) {
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(3);
  }
  for (const { text } of [
    ...SHIPPER_REGISTER_DIALOGUE,
    ...SHIPPER_GEAR_DIALOGUE,
    ...Object.values(SHIPPER_RANK_UP_DIALOGUE).flat(),
  ]) {
    expect(text.length).toBeLessThanOrEqual(120);
  }

  expect(Object.keys(SHIPPER_INCIDENT_TEXT)).toHaveLength(8);
  for (const [code, incident] of Object.entries(SHIPPER_INCIDENT_TEXT)) {
    expect(incident.prompt).toHaveLength(3);
    expect(incident.accept.length).toBeLessThanOrEqual(24);
    expect(incident.refuse?.length ?? 0).toBeLessThanOrEqual(24);
    expect(incident.refuse === null).toBe(
      code === "LATE_CUSTOMER" || code === "NO_SHOW",
    );
    expect(incident.afterRefuse === null).toBe(incident.refuse === null);
    for (const line of [
      ...incident.prompt,
      incident.afterAccept,
      incident.afterRefuse ?? "",
    ]) {
      expect(line.length).toBeLessThanOrEqual(120);
    }
  }

  expect(Object.keys(SHIPPER_REVIEW_LINES)).toHaveLength(10);
  for (const lines of Object.values(SHIPPER_REVIEW_LINES)) {
    expect(lines).toHaveLength(3);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(120);
    }
  }

  expect(LICENSE_QUESTIONS.length).toBeGreaterThanOrEqual(24);
  expect(new Set(LICENSE_QUESTIONS.map(({ id }) => id)).size).toBe(
    LICENSE_QUESTIONS.length,
  );
  for (const { answer, options } of LICENSE_QUESTIONS) {
    expect(options.length).toBeGreaterThanOrEqual(3);
    expect(options.length).toBeLessThanOrEqual(4);
    expect(Number.isInteger(answer)).toBe(true);
    expect(answer).toBeGreaterThanOrEqual(0);
    expect(answer).toBeLessThan(options.length);
  }

  const criticalQuestions = LICENSE_QUESTIONS.filter(
    ({ critical }) => critical,
  );
  expect(criticalQuestions.length).toBeGreaterThanOrEqual(6);
  for (const licenseClass of ["A1", "B"] as const) {
    expect(
      criticalQuestions.some(({ classes }) => classes.includes(licenseClass)),
    ).toBe(true);
  }
});
