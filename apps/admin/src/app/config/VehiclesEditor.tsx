"use client";

import {
  DEFAULT_PAINT_FLOOR,
  DEFAULT_PAINT_PERCENT,
} from "@avoria/game-config";
import { FIELD_SECTIONS } from "../../constants/config-meta";
import { useAdminStore } from "../../lib/admin-store";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui";

type Vehicle = {
  kind: string;
  name: string;
  tier: "basic" | "mid" | "luxury" | "premium" | "legend";
  unlockLevel: number;
  paintPercent?: number;
  paintFloor?: number;
  priceXu: number;
  priceGems: number | null;
  seats: number;
  speed: number;
  energy: "none" | "electric" | "petrol";
  rangeM: number;
  chargeSeconds?: number;
  soldAt: string;
};
type VehiclesConfig = Record<string, Vehicle>;

const TIER = {
  basic: "Cơ bản",
  mid: "Trung bình",
  luxury: "Sang trọng",
  premium: "Cao cấp",
  legend: "Huyền thoại",
} as const;
const ENERGY = { none: "Đạp", electric: "Điện", petrol: "Xăng" } as const;

/** Bảng mẫu xe: giá Xu/Kim cương, cấp mở, tốc độ, quãng đường. */
export function VehiclesEditor() {
  const cfg = useAdminStore(
    (s) => s.rawConfig.vehicles as VehiclesConfig | undefined,
  );
  if (!cfg) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          Chưa tải được config xe (server cần chạy bản có domain vehicles).
        </CardContent>
      </Card>
    );
  }
  const set = (code: string, patch: Partial<Vehicle>) =>
    useAdminStore.setState((s) => ({
      rawConfig: {
        ...s.rawConfig,
        vehicles: { ...cfg, [code]: { ...cfg[code]!, ...patch } },
      },
    }));
  const int = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-border pb-4">
        <CardTitle>{FIELD_SECTIONS.vehicles[0]?.label}</CardTitle>
        <CardDescription>
          Giá Xu 0 = tặng miễn phí. Để trống Kim cương = không bán bằng Kim
          cương. Tốc độ và quãng đường hiển thị theo km/h và km.
        </CardDescription>
      </CardHeader>

      <Table className="table-fixed text-[13px] [overflow-wrap:anywhere]">
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className="px-2">
              Mẫu xe
            </TableHead>
            <TableHead scope="col" className="px-2">
              Giá (Xu)
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {Object.entries(cfg).map(([code, v]) => (
            <TableRow key={code}>
              <TableCell colSpan={2} className="px-2">
                <div className="grid grid-cols-2 items-start gap-2">
                  <label className="min-w-0 space-y-1">
                    <span className="block font-mono text-xs">{code}</span>
                    <Input
                      value={v.name}
                      onChange={(e) => set(code, { name: e.target.value })}
                    />
                  </label>
                  <div className="min-w-0 space-y-1">
                    <span className="block text-xs">Giá (Xu)</span>
                    <Input
                      aria-label="Giá (Xu)"
                      type="number"
                      min={0}
                      value={v.priceXu}
                      onChange={(e) =>
                        set(code, { priceXu: int(e.target.value) })
                      }
                      className="font-mono tabular-nums"
                    />
                  </div>
                </div>
                <details className="mt-2 text-xs">
                  <summary className="cursor-pointer font-medium text-primary">
                    Chi tiết xe
                  </summary>
                  <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3 rounded-lg bg-muted/30 p-3">
                    <label>
                      Phí sơn và mâm (%)
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        value={v.paintPercent ?? DEFAULT_PAINT_PERCENT}
                        onChange={(e) =>
                          set(code, { paintPercent: int(e.target.value) })
                        }
                      />
                    </label>
                    {!v.priceXu && (
                      <label>
                        Phí xe miễn phí (Xu)
                        <Input
                          type="number"
                          min={1}
                          value={v.paintFloor ?? DEFAULT_PAINT_FLOOR}
                          onChange={(e) =>
                            set(code, { paintFloor: int(e.target.value) })
                          }
                        />
                      </label>
                    )}
                    <label className="min-w-0 space-y-1">
                      <span className="block text-muted-foreground">Hạng</span>
                      <select
                        value={v.tier}
                        onChange={(e) =>
                          set(code, { tier: e.target.value as Vehicle["tier"] })
                        }
                        className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                      >
                        {Object.entries(TIER).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="min-w-0 space-y-1">
                      <span className="block text-muted-foreground">
                        Năng lượng
                      </span>
                      {ENERGY[v.energy]}
                    </label>
                    <label className="min-w-0 space-y-1">
                      <span className="block text-muted-foreground">
                        Giá (Kim cương)
                      </span>
                      <Input
                        type="number"
                        min={0}
                        value={v.priceGems ?? ""}
                        placeholder="Không bán"
                        onChange={(e) =>
                          set(code, {
                            priceGems:
                              e.target.value === ""
                                ? null
                                : int(e.target.value),
                          })
                        }
                        className="font-mono tabular-nums"
                      />
                    </label>
                    <label className="min-w-0 space-y-1">
                      <span className="block text-muted-foreground">
                        Cấp mở khóa
                      </span>
                      <Input
                        type="number"
                        min={1}
                        value={v.unlockLevel}
                        onChange={(e) =>
                          set(code, {
                            unlockLevel: Math.max(1, int(e.target.value)),
                          })
                        }
                        className="font-mono tabular-nums"
                      />
                    </label>
                    <label className="min-w-0 space-y-1">
                      <span className="block text-muted-foreground">
                        Số chỗ (cả lái xe)
                      </span>
                      <Input type="number" min={1} max={v.kind === "car" ? 7 : v.kind === "motorbike" ? 2 : 1} value={v.seats}
                        onChange={(e) => set(code, { seats: Number(e.target.value) })} />
                    </label>
                    <label className="min-w-0 space-y-1">
                      <span className="block text-muted-foreground">
                        Tốc độ (km/h)
                      </span>
                      <Input
                        type="number"
                        min={1}
                        value={Math.round(v.speed * 3.6 * 10) / 10}
                        onChange={(e) =>
                          set(code, {
                            speed: Math.max(
                              0.1,
                              (Number(e.target.value) || 0) / 3.6,
                            ),
                          })
                        }
                        className="font-mono tabular-nums"
                      />
                    </label>
                    <label className="min-w-0 space-y-1">
                      <span className="block text-muted-foreground">
                        Quãng đường (km)
                      </span>
                      {v.energy === "none" ? (
                        "—"
                      ) : (
                        <Input
                          type="number"
                          min={0}
                          value={v.rangeM / 1000}
                          onChange={(e) =>
                            set(code, {
                              rangeM: int(
                                String(Number(e.target.value) * 1000),
                              ),
                            })
                          }
                          className="font-mono tabular-nums"
                        />
                      )}
                    </label>
                    <label className="min-w-0 space-y-1">
                      <span className="block text-muted-foreground">
                        Sạc đầy (giây)
                      </span>
                      {v.energy === "electric" ? (
                        <Input
                          type="number"
                          min={1}
                          value={v.chargeSeconds ?? 0}
                          onChange={(e) =>
                            set(code, {
                              chargeSeconds: Math.max(1, int(e.target.value)),
                            })
                          }
                          className="font-mono tabular-nums"
                        />
                      ) : (
                        "—"
                      )}
                    </label>
                  </div>
                </details>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
