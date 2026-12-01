"use client";

import React from "react";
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
  priceXu: number;
  priceGems: number | null;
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
  const head = [
    "Mã",
    "Tên",
    "Hạng",
    "Năng lượng",
    "Giá Xu",
    "Giá Kim cương",
    "Cấp mở",
    "Tốc độ (km/h)",
    "Quãng đường (km)",
    "Sạc đầy (giây)",
  ];

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-border pb-4">
        <CardTitle>Mẫu xe</CardTitle>
        <CardDescription>
          Giá Xu 0 = tặng miễn phí. Để trống Kim cương = không bán bằng Kim
          cương. 10.000đ = 10 Kim cương.
        </CardDescription>
      </CardHeader>

      <Table className="text-[13px]">
        <TableHeader>
          <TableRow>
            {head.map((h) => (
              <TableHead key={h} className="whitespace-nowrap">
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {Object.entries(cfg).map(([code, v]) => (
            <TableRow key={code}>
              <TableCell className="font-mono text-xs">{code}</TableCell>
              <TableCell className="min-w-[140px]">
                <Input
                  value={v.name}
                  onChange={(e) => set(code, { name: e.target.value })}
                />
              </TableCell>
              <TableCell>
                <select
                  value={v.tier}
                  onChange={(e) =>
                    set(code, { tier: e.target.value as Vehicle["tier"] })
                  }
                  className="h-9 rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  {Object.entries(TIER).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </TableCell>
              <TableCell>{ENERGY[v.energy]}</TableCell>
              <TableCell className="min-w-[110px]">
                <Input
                  type="number"
                  min={0}
                  value={v.priceXu}
                  onChange={(e) => set(code, { priceXu: int(e.target.value) })}
                  className="font-mono tabular-nums"
                />
              </TableCell>
              <TableCell className="min-w-[100px]">
                <Input
                  type="number"
                  min={0}
                  value={v.priceGems ?? ""}
                  placeholder="Không bán"
                  onChange={(e) =>
                    set(code, {
                      priceGems:
                        e.target.value === "" ? null : int(e.target.value),
                    })
                  }
                  className="font-mono tabular-nums"
                />
              </TableCell>
              <TableCell className="min-w-[80px]">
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
              </TableCell>
              <TableCell className="min-w-[90px]">
                <Input
                  type="number"
                  min={1}
                  value={Math.round(v.speed * 3.6 * 10) / 10}
                  onChange={(e) =>
                    set(code, {
                      speed: Math.max(0.1, (Number(e.target.value) || 0) / 3.6),
                    })
                  }
                  className="font-mono tabular-nums"
                />
              </TableCell>
              <TableCell className="min-w-[90px]">
                {v.energy === "none" ? (
                  "—"
                ) : (
                  <Input
                    type="number"
                    min={0}
                    value={v.rangeM / 1000}
                    onChange={(e) =>
                      set(code, {
                        rangeM: int(String(Number(e.target.value) * 1000)),
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                )}
              </TableCell>
              <TableCell className="min-w-[90px]">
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
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
