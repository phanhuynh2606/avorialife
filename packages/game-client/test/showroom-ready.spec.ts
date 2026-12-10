import { expect, it, vi } from "vitest";
import { INTERIORS, type InteriorSlot } from "@avoria/game-config";
import { useShowroomReady } from "../src/hooks/use-showroom-ready";

vi.mock("react", () => ({
  useMemo: (create: () => unknown) => create(),
  useCallback: (callback: unknown) => callback,
  useRef: (value: unknown) => ({ current: value }),
  useEffect: (effect: () => void) => effect(),
}));

it("does not open the scene until every vehicle group has become visible", () => {
  const def = Object.values(INTERIORS).find((room) => room.kind === "showroom");
  if (!def || def.kind !== "showroom") throw new Error("No showroom");
  const slots = def.slots.slice(0, 2);
  const ready = vi.fn();
  const notify = useShowroomReady(slots, ready);
  notify(slots[0]!, true);
  notify(slots[0]!, true);
  notify({ ...slots[1]! } as InteriorSlot, true);
  expect(ready).not.toHaveBeenCalled();
  notify(slots[1]!, true);
  expect(ready).toHaveBeenCalledOnce();
  notify(slots[0]!, false);
  notify(slots[1]!, true);
  expect(ready).toHaveBeenCalledOnce();
});
