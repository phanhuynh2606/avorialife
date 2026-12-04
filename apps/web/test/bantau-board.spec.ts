import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import BantauBoard from "../src/components/minigame/boards/bantau";

it("renders each touching ship from its own start cell", () => {
  type Props = ComponentProps<typeof BantauBoard>;
  const hidden: Props["view"]["boards"][number] = {
    cells: Array(100).fill("unknown"),
    sunk: [],
  };
  const cells = [...hidden.cells];
  cells.fill("ship", 0, 5);
  const props: Props = {
    tableId: "fleet",
    mySeat: 0,
    seats: [],
    hints: false,
    canAct: false,
    act: () => {},
    deadline: null,
    view: {
      size: 10,
      fleet: [5, 4, 3, 3, 2],
      turn: 0,
      phase: "battle",
      playersReady: 2,
      boards: [hidden, hidden],
      own: {
        board: { cells, sunk: [] },
        ships: [
          [0, 1, 2],
          [3, 4],
        ],
        placed: 2,
        locked: true,
      },
      opponent: hidden,
    },
  };
  const html = renderToStaticMarkup(createElement(BantauBoard, props));
  expect(html).toMatch(
    /data-idx="0"[^>]*><img class="bt-ship" src="\/minigames\/bantau\/ship3\.webp"/,
  );
  expect(html).toMatch(
    /data-idx="3"[^>]*><img class="bt-ship" src="\/minigames\/bantau\/ship2\.webp"/,
  );
  expect(html).not.toMatch(
    /class="bt-ship" src="\/minigames\/bantau\/ship5\.webp"/,
  );
});
