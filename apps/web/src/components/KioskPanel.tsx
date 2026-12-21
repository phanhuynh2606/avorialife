import { useState, useEffect, useCallback } from "react";
import {
  GuildRoutes,
  KIOSK_ACTION,
  type KioskAction,
  type KioskStatus,
} from "@avoria/contracts";
import { KIOSK_SLOTS } from "@avoria/game-config";
import { api } from "../lib/api";
import { usePanelAction } from "../hooks/use-panel-action";
import { GameSelect } from "./GameSelect";
import { AlertDialog } from "./ui";
const path = GuildRoutes.BASE + "/" + GuildRoutes.KIOSKS;
export function KioskPanel({
  manager,
  fund,
  embedded,
  onChanged,
}: {
  manager: boolean;
  fund: string;
  embedded: boolean;
  onChanged: () => void;
}) {
  const [market, setMarket] = useState<KioskStatus>();
  const [failed, setFailed] = useState(false);
  const [code, setCode] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [confirm, setConfirm] = useState<{
    message: string;
    action: KioskAction;
  }>();
  const load = useCallback(async () => {
    try {
      setMarket(await api<KioskStatus>(path));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const { busy, act, error } = usePanelAction(load, onChanged);
  const selected =
    market?.goods.find((g) => g.code === code) ?? market?.goods[0];
  if (confirm)
    return (
      <AlertDialog
        embedded={embedded}
        title="Ki-ốt HTX"
        message={confirm.message}
        cancel="Hủy"
        action="Đồng ý"
        onCancel={() => setConfirm(undefined)}
        onAction={() => {
          setConfirm(undefined);
          void act(path, confirm.action);
        }}
      />
    );
  return (
    <div className="gpn-qlist">
      {(failed || error) && (
        <p className="gpn-err" role="alert">
          {error || "Không tải được quầy."}
        </p>
      )}
      <button
        className="gpn-btn sm"
        disabled={busy}
        onClick={() => void load()}
      >
        Cập nhật doanh thu
      </button>
      {market && (
        <>
          <p className="gpn-hint">
            Phố đi bộ Hồ Gươm · Quỹ {fund} Xu. Thuê đến 00:00 thứ Hai, phí{" "}
            {market.rentXu} Xu. {market.guestsPerHour} khách/giờ trước cộng
            hưởng. Thuế {market.taxPercent}%, trần {market.capXu} Xu/tuần.
          </p>
          {KIOSK_SLOTS.map((slot) => {
            const stall = market.stalls.find((s) => s.slot === slot);
            return (
              <div className="gpn-fcard" key={slot}>
                <div className="gpn-finfo">
                  <strong>
                    Quầy {slot} · {stall?.name ?? "Còn trống"}
                  </strong>
                  {!stall && manager && !market.stalls.some((s) => s.mine) && (
                    <button
                      className="gpn-btn sm"
                      disabled={busy || BigInt(fund) < BigInt(market.rentXu)}
                      onClick={() =>
                        setConfirm({
                          message:
                            "Trừ " +
                            market.rentXu +
                            " Xu từ quỹ HTX để thuê quầy " +
                            slot +
                            " đến 00:00 thứ Hai tới.",
                          action: { kind: KIOSK_ACTION.RENT, slot },
                        })
                      }
                    >
                      Thuê quầy
                    </button>
                  )}
                  {stall?.mine && (
                    <>
                      <small>
                        Còn {stall.remaining} sản phẩm · Đã bán {stall.gross} Xu
                      </small>
                      {manager && (
                        <button
                          className="gpn-btn sm"
                          disabled={busy || !stall.due}
                          onClick={() =>
                            void act(path, { kind: KIOSK_ACTION.COLLECT, slot })
                          }
                        >
                          Thu {stall.due} Xu vào quỹ
                        </button>
                      )}
                      {selected ? (
                        <>
                          <GameSelect
                            label="Hàng trong túi"
                            value={selected.code}
                            onValueChange={(v) => {
                              setCode(v);
                              setQuantity("1");
                            }}
                            options={market.goods.map((g) => ({
                              value: g.code,
                              label:
                                g.name +
                                " × " +
                                g.quantity +
                                " · " +
                                g.price +
                                " Xu",
                            }))}
                          />
                          <form
                            className="gpn-gc-form"
                            onSubmit={(e) => {
                              e.preventDefault();
                              setConfirm({
                                message:
                                  "Chuyển " +
                                  quantity +
                                  " " +
                                  selected.name +
                                  " từ túi lên quầy. Xu bán hàng vào quỹ HTX.",
                                action: {
                                  kind: KIOSK_ACTION.STOCK,
                                  slot,
                                  code: selected.code,
                                  quantity: Number(quantity),
                                },
                              });
                            }}
                          >
                            <input
                              type="number"
                              aria-label="Số lượng bày"
                              required
                              min={1}
                              max={Math.min(10000, selected.quantity)}
                              value={quantity}
                              onChange={(e) => setQuantity(e.target.value)}
                            />
                            <button className="gpn-btn sm" disabled={busy}>
                              Bày hàng
                            </button>
                          </form>
                        </>
                      ) : (
                        <small>
                          Mang món nấu, nông sản hoặc cá trong túi để bày hàng.
                        </small>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
          <p className="gpn-hint">
            Khách mua theo thứ tự bày. Quầy cạnh bên khác nhóm hút thêm khách,
            cùng nhóm chia khách. Hết tuần quỹ tự nhận Xu, hàng dư về túi người
            bày hoặc hộp thư.
          </p>
        </>
      )}
    </div>
  );
}
