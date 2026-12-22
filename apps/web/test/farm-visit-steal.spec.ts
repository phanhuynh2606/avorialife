import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PlotPanel, TreePanel } from "../src/components/PlotPanel";

const visit = {
  owner: { username: "ban", displayName: "Bạn", level: 17 },
  steal: { unlockLevel: 17, energyCost: 4 },
};
const tree = {
  code: "tree_starfruit",
  name: "Cây khế",
  owned: true,
  ripe: true,
  readyAt: "2026-01-01T00:00:00.000Z",
  cycleSeconds: 3600,
  source: "default" as const,
  unlockLevel: 5,
};
const common = { offset: 0, onClose: vi.fn(), onChanged: vi.fn(), onError: vi.fn() };

function renderTree(props: Partial<ComponentProps<typeof TreePanel>> = {}) {
  return renderToStaticMarkup(createElement(TreePanel, { ...common, tree, visit, level: 17, ...props }));
}

describe("Vặt trộm ở vườn bạn", () => {
  it("chỉ hiện Vặt quả với cây chín và hai người đủ cấp đã publish", () => {
    expect(renderTree()).toContain("Vặt quả (−4 Thể lực)");
    expect(renderTree()).not.toContain("Hái quả");
    expect(renderTree({ level: 11 })).toContain("Vặt trộm mở từ Cấp 17");
    expect(renderTree({ visit: { ...visit, owner: { ...visit.owner, level: 16 } } })).toContain("Chủ vườn chưa đạt Cấp 17");
    expect(renderTree({ tree: { ...tree, readyAt: "9999-01-01T00:00:00.000Z" } })).not.toContain("Vặt quả");
    expect(renderTree({ visit: { owner: visit.owner } })).not.toContain("Vặt quả");
    expect(renderTree({ visit: null })).toContain("Hái quả");
  });

  it("ô chín dùng cùng ngưỡng và giá thể lực từ API thăm vườn", () => {
    vi.stubGlobal("window", { innerWidth: 375, innerHeight: 640 });
    try {
      const html = renderToStaticMarkup(createElement(PlotPanel, {
        ...common, visit, level: 17, at: [160, 140], items: [], onPatch: vi.fn(),
        plot: { plotIndex: 0, status: "READY", cropKey: null, plantedAt: tree.readyAt, harvestDueAt: tree.readyAt, hasWater: true, hasWeed: false, hasBug: false, fertilized: false },
      }));
      expect(html).toContain("Vặt trộm (−4 Thể lực)");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("Cây chưa mở ở vườn mình", () => {
  it("cây khế có sẵn chỉ báo cấp mở, không bảo mua giống", () => {
    const locked = { ...tree, owned: false, ripe: false, readyAt: null };
    const html = renderTree({ visit: null, level: 1, tree: locked });
    expect(html).toContain("hái quả được từ Cấp 5");
    expect(html).not.toContain("mua cây giống");
    expect(renderTree({ visit: null, tree: { ...locked, source: "buy" } })).toContain("mua cây giống");
  });
});

it("shows progress and rotation only for seeds from another family", () => {
  vi.stubGlobal("window", { innerWidth: 375, innerHeight: 640 });
  try {
    const html = renderToStaticMarkup(createElement(PlotPanel, {
      ...common, at: [160, 140], onPatch: vi.fn(),
      mastery: {seed_wheat: 51, seed_carrot: 205, seed_corn: 600},
      items: ["seed_wheat", "seed_carrot", "seed_corn"].map(code => ({code,name:code,type:"SEED",quantity:3})),
      plot: { plotIndex: 0, status: "EMPTY", lastFamily: "Ngũ cốc", cropKey: null, plantedAt: null, harvestDueAt: null, hasWater: false, hasWeed: false, hasBug: false, fertilized: false },
    }));
    expect(html).toContain("Đồng 51/200");
    expect(html).toContain("Bạc 205/600");
    expect(html).toContain("Vàng 600/600");
    expect(html.match(/Luân canh \+12% EXP/g)).toHaveLength(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
