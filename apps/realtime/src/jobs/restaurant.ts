import type { CareerIntent, Cup, Dining } from "@avoria/contracts";
import type { CareerRules } from "@avoria/game-config";

const menu = [
  ["Bò xào", "dish_bo_xao"],
  ["Thịt kho", "dish_thit_kho"],
  ["Canh cà chua", "dish_canh_ca_chua"],
  ["Gà luộc", "dish_ga_luoc"],
] as const;

function guest(n: number, noOnions: boolean): Dining[number] {
  const [dish, icon] = menu[n % menu.length]!;
  return { dish, icon, noOnions, state: "guest", readyAt: 0 };
}
export function openDining(): Dining {
  return [guest(0, false), guest(0, true)];
}

export function serveTable(
  c: Cup,
  i: CareerIntent,
  now: number,
  r: CareerRules,
) {
  if (i.action === "quit") {
    c.quit = true;
    return;
  }
  if (!("index" in i)) return;
  const t = c.dining?.[i.index];
  if (!t) return;
  const name = i.index === 0 ? "A" : "B";
  if (i.action === "order" && t.state === "guest") {
    t.state = "cooking";
    t.readyAt = now + r.kitchenSeconds * 1000;
    c.message = "Bếp đã nhận phiếu bàn " + name;
  } else if (
    i.action === "collect" &&
    t.state === "cooking" &&
    now >= t.readyAt
  ) {
    t.state = "tray";
    c.message = "Đã lấy món bàn " + name + ". Chọn món trên khay rồi chạm bàn.";
  } else if (
    (i.action === "deliverA" || i.action === "deliverB") &&
    t.state === "tray"
  ) {
    if (i.action !== "deliver" + name) {
      c.fixes++;
      c.message = "Nhầm bàn rồi! Món vẫn trên khay.";
      return;
    }
    t.state = "dirty";
    c.message = "Khách cảm ơn! Dọn bàn " + name + " để hoàn tất phiếu.";
  } else if (i.action === "clear" && t.state === "dirty") {
    c.completed++;
    Object.assign(t, guest(c.completed, !t.noOnions));
    c.message = "Bàn " + name + " đã sạch!";
  }
}
