// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MINIGAME_CONFIG } from "@avoria/game-config";
import { MoleGame } from "../src/components/minigame/MoleGame";
import { LobbyBoard } from "../src/components/minigame/LobbyBoard";
import { VoiceDock } from "../src/components/play/VoiceDock";
import { TicketShopPanel } from "../src/components/TicketShopPanel";
import { api } from "../src/lib/api";

vi.mock("../src/lib/api", () => ({ api: vi.fn() }));

const container = document.createElement("div");
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("đưa nút nghe vào bàn đang mở và trả về HUD khi đóng bảng", async () => {
  const host = document.createElement("div");
  const socket = io({ autoConnect: false });
  const render = (tableHost: HTMLDivElement | null) =>
    act(async () =>
      root.render(
        <VoiceDock
          socket={socket}
          channel="table-1"
          tableHost={tableHost}
          open={false}
          setOpen={vi.fn()}
          toast={vi.fn()}
          navigate={vi.fn()}
        />,
      ),
    );
  await render(host);
  expect(host.textContent).toContain("Bật nghe · Bàn");
  expect(container.querySelector("button")).toBeNull();
  await render(null);
  expect(host.textContent).toBe("");
  expect(container.textContent).toContain("Bật nghe · Bàn");
});

it("không vào nhanh Bầu Cua bằng Xu", async () => {
  const quick = vi.fn();
  await act(async () =>
    root.render(
      <LobbyBoard
        game="baucua"
        onQuick={quick}
        onCode={vi.fn()}
        onJoin={vi.fn()}
        onWatch={vi.fn()}
        onCreate={vi.fn()}
        lobby={{
          ok: true,
          tables: [],
          stakes: [10],
          myTableId: null,
          games: [
            {
              name: "Bầu Cua",
              code: "baucua",
              players: [2, 6],
              economy: ["free_chips"],
              presets: [],
              defaultPreset: null,
              tweaks: {},
            },
          ],
        }}
      />,
    ),
  );
  const button = (name: string) =>
    Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(name),
    )!;
  expect(button("Vào nhanh").disabled).toBe(false);
  await act(async () => button("Cược Xu").click());
  expect(button("Vào nhanh").disabled).toBe(true);
  button("Vào nhanh").click();
  expect(quick).not.toHaveBeenCalled();
});

it("quầy đổi quà cho tải lại khi lỗi", async () => {
  vi.mocked(api).mockRejectedValue(new Error("offline"));
  await act(async () =>
    root.render(<TicketShopPanel onChanged={vi.fn()} onToast={vi.fn()} />),
  );
  expect(container.textContent).toContain("Thử lại");
  await act(async () => container.querySelector("button")!.click());
  expect(api).toHaveBeenCalledTimes(2);
});

it("đóng Đuổi Chuột giữa lượt chỉ hủy đúng lượt đang chơi", async () => {
  const roundId = "e6170aad-3c65-494b-8149-04144e30e043";
  vi.mocked(api)
    .mockResolvedValueOnce({ roundId, seed: 1, rules: MINIGAME_CONFIG.mole })
    .mockResolvedValueOnce({ score: 0, tickets: 0 });
  await act(async () =>
    root.render(<MoleGame onBack={vi.fn()} onBalanceChanged={vi.fn()} />),
  );
  await act(async () =>
    container.querySelector<HTMLButtonElement>(".btn-primary")!.click(),
  );
  expect(container.querySelector('[role="timer"]')).toBeTruthy();
  await act(async () => root.render(null));
  expect(api).toHaveBeenLastCalledWith(expect.any(String), {
    method: "POST",
    body: JSON.stringify({ roundId, inputs: [], cancel: true }),
  });
});
