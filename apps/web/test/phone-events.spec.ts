import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EventContributionForm } from "../src/components/PhoneEventsCard";

const goal = {
  name: "Kho tiệc",
  metricCode: "crop",
  currentValue: "5",
  maxPerDay: 10,
  minContribution: 1,
  contributedToday: 8,
  totalContributed: 8,
  milestones: [],
};

describe("Đóng góp sự kiện từ Điện thoại", () => {
  const form = (contributedToday: number) =>
    renderToStaticMarkup(
      React.createElement(EventContributionForm, {
        goal: { ...goal, contributedToday },
        bag: [
          { code: "crop_wheat", name: "Lúa mì", type: "CROP", quantity: 1 },
          { code: "crop_wheat", name: "Lúa mì", type: "CROP", quantity: 2 },
          { code: "seed_wheat", name: "Hạt giống", type: "SEED", quantity: 8 },
        ],
        disabled: false,
        onReload: vi.fn(),
        onSubmit: vi.fn(),
      }),
    );

  it("gộp chồng nông sản và giới hạn theo số còn được góp hôm nay", () => {
    const markup = form(8);
    expect(markup).toContain("Đóng góp");
    expect(markup).toContain('max="2"');
    expect(markup).not.toContain("Hạt giống");
  });

  it("khóa thao tác sau khi đã góp đủ ngày", () => {
    const markup = form(10);
    expect(markup).toContain("Đã góp đủ 10 nông sản hôm nay");
    expect(markup).not.toContain('type="submit"');
  });
});
