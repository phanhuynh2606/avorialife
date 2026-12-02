import type { FarmItem } from "../components/PlotPanel";
import { api } from "./api";

export async function loadPlayBag(): Promise<FarmItem[]> {
  const { bag } = await api<{ bag: { items: FarmItem[] } }>("v1/inventory");
  return bag.items;
}
