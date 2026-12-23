import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Barista } from "../src/components/Barista";

// Bảng kết quả vẽ qua portal ra body, còn renderToStaticMarkup không có DOM.
vi.mock("react-dom", () => ({ createPortal: (node: unknown) => node }));
vi.stubGlobal("document", { body: null });

it("phân biệt ca thử mở thẻ với tiền công ca chính thức", () => {
  const card = {
    applied: true,
    trained: true,
    hourly: 0,
    title: "Học việc",
    points: 0,
    pay: 0,
    next: "",
  };
  const result = {
    restaurant: false,
    retail: false,
    id: "test",
    completed: 1,
    fixes: 0,
    quit: false,
    xp: 0,
  };
  function render(practice: boolean, paid: number) {
    return renderToStaticMarkup(
      <Barista
        serverNow={0}
        send={() => undefined}
        view={{
          ...card,
          restaurant: card,
          retail: card,
          cups: 1,
          seconds: 60,
          pourMs: 1000,
          tolerance: 0,
          nextAt: 0,
          cupXp: 0,
          result: { ...result, practice, paid },
        }}
      />,
    );
  }
  expect(render(true, 0)).toContain("Ca thử để học nghề");
  expect(render(false, 0)).toContain("+0 Xu");
  expect(render(false, 52)).toContain("+52 Xu");
});
