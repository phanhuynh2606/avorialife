// @vitest-environment happy-dom
import { RealtimeEvents } from "@avoria/contracts";
import {
  HANOI_DISCOVERIES,
  HANOI_DISCOVERY_GROUPS,
  HANOI_EXPLORER_STOPS,
  HANOI_EXPLORER_TITLE,
} from "@avoria/game-config";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { DiscoveryBook } from "../src/components/play/DiscoveryBook";
import { api } from "../src/lib/api";

vi.mock("../src/lib/api", () => ({ api: vi.fn() }));

it("cho thử lại, chỉ đường tới điểm còn thiếu và nhận dấu khi đang mở sổ", async () => {
  const codes = HANOI_DISCOVERIES.map((stop) => stop.code);
  vi.mocked(api)
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({
      discoveries: codes.slice(1),
      pages: { dishes: [{ code: "dish", count: 1, firstAt: null }] },
    })
    .mockResolvedValueOnce({
      discoveries: HANOI_EXPLORER_STOPS,
      pages: {
        dishes: [
          {
            code: "dish",
            name: "Bánh",
            mastery: { count: 600, tier: 3, target: 600, reductionPct: 10 },
          },
        ],
      },
    });
  const host = document.createElement("div");
  const root = createRoot(host);
  const navigate = vi.fn();
  try {
    await act(async () => root.render(<DiscoveryBook onNavigate={navigate} />));
    expect(host.textContent).toContain("Thử lại");
    await act(async () => host.querySelector("button")!.click());
    expect(host.querySelectorAll("summary")).toHaveLength(
      HANOI_DISCOVERY_GROUPS.length,
    );
    expect(host.textContent).toContain("Phố Tràng Tiền");
    expect(host.querySelectorAll("button")).toHaveLength(1);
    host.querySelector("button")!.click();
    expect(navigate).toHaveBeenCalledWith(codes[0]);
    await act(async () => {
      window.dispatchEvent(new Event(RealtimeEvents.LANDMARK_DISCOVERED));
    });
    expect(host.textContent).toContain(
      `Đã mở danh hiệu ${HANOI_EXPLORER_TITLE.name}`,
    );
    expect(host.textContent).toContain("Đầu bếp vàng");
    expect(host.textContent).toContain("Vàng · −10% thời gian");
    expect(host.textContent).toContain("600 lượt nhận");
    expect(host.querySelectorAll("button")).toHaveLength(
      codes.length - HANOI_EXPLORER_STOPS.length,
    );
  } finally {
    await act(async () => root.unmount());
  }
});
