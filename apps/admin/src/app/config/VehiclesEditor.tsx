"use client";

import React from "react";
import { useAdminStore } from "../../lib/admin-store";
import { Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui";

// Cùng hình VehicleSchema trong packages/game-config (admin không phụ thuộc gói đó; server kiểm lại khi validate/publish)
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

const TIER = { basic: "Cơ bản", mid: "Trung bình", luxury: "Sang trọng", premium: "Cao cấp", legend: "Huyền thoại" } as const;
const ENERGY = { none: "Đạp", electric: "Điện", petrol: "Xăng" } as const;

/** Bảng mẫu xe: giá Xu/Kim cương, cấp mở, tốc độ, quãng đường. Sửa vào bản nháp rawConfig.vehicles rồi publish như domain khác. */
export function VehiclesEditor() {
  const cfg = useAdminStore((s) => s.rawConfig.vehicles as VehiclesConfig | undefined);
  if (!cfg) return <p>Chưa tải được config xe (server cần chạy bản có domain vehicles).</p>;
  const set = (code: string, patch: Partial<Vehicle>) =>
    useAdminStore.setState((s) => ({ rawConfig: { ...s.rawConfig, vehicles: { ...cfg, [code]: { ...cfg[code]!, ...patch } } } }));
  const int = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
  const head = ["Mã", "Tên", "Hạng", "Năng lượng", "Giá Xu", "Giá Kim cương", "Cấp mở", "Tốc độ (km/h)", "Quãng đường (km)", "Sạc đầy (giây)"];

  return (
    <div style={{ backgroundColor: "#FFFFFF", border: "1px solid #E3E6E1", borderRadius: 12, padding: 20, display: "grid", gap: 16 }}>
      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Mẫu xe</h3>
      <p style={{ margin: 0, fontSize: 13, color: "#59615A" }}>
        Thêm/bớt mẫu xe cần file mô hình (public/models/vehicles) và sửa packages/game-config, ở đây chỉ chỉnh số.
        Giá Xu 0 = tặng miễn phí. Để trống Kim cương = không bán bằng Kim cương. 10.000đ = 10 Kim cương.
      </p>
      <div style={{ overflowX: "auto" }}>
        <Table className="text-[13px]">
          <TableHeader>
            <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
              {head.map((h) => (
                <TableHead key={h} className="px-3 h-10 whitespace-nowrap">{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {Object.entries(cfg).map(([code, v]) => (
              <TableRow key={code}>
                <TableCell className="p-3 font-mono">{code}</TableCell>
                <TableCell className="p-3 min-w-[140px]">
                  <Input value={v.name} onChange={(e) => set(code, { name: e.target.value })} />
                </TableCell>
                <TableCell className="p-3">
                  <select value={v.tier} onChange={(e) => set(code, { tier: e.target.value as Vehicle["tier"] })}>
                    {Object.entries(TIER).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                </TableCell>
                <TableCell className="p-3">{ENERGY[v.energy]}</TableCell>
                <TableCell className="p-3 min-w-[110px]">
                  <Input type="number" min={0} value={v.priceXu} onChange={(e) => set(code, { priceXu: int(e.target.value) })} />
                </TableCell>
                <TableCell className="p-3 min-w-[100px]">
                  <Input
                    type="number"
                    min={0}
                    value={v.priceGems ?? ""}
                    placeholder="Không bán"
                    onChange={(e) => set(code, { priceGems: e.target.value === "" ? null : int(e.target.value) })}
                  />
                </TableCell>
                <TableCell className="p-3 min-w-[80px]">
                  <Input type="number" min={1} value={v.unlockLevel} onChange={(e) => set(code, { unlockLevel: Math.max(1, int(e.target.value)) })} />
                </TableCell>
                <TableCell className="p-3 min-w-[90px]">
                  {/* lưu m/s, nhập km/h cho dễ hình dung */}
                  <Input
                    type="number"
                    min={1}
                    value={Math.round(v.speed * 3.6 * 10) / 10}
                    onChange={(e) => set(code, { speed: Math.max(0.1, (Number(e.target.value) || 0) / 3.6) })}
                  />
                </TableCell>
                <TableCell className="p-3 min-w-[90px]">
                  {v.energy === "none" ? "—" : (
                    <Input type="number" min={0} value={v.rangeM / 1000} onChange={(e) => set(code, { rangeM: int(String(Number(e.target.value) * 1000)) })} />
                  )}
                </TableCell>
                <TableCell className="p-3 min-w-[90px]">
                  {v.energy === "electric" ? (
                    <Input type="number" min={1} value={v.chargeSeconds ?? 0} onChange={(e) => set(code, { chargeSeconds: Math.max(1, int(e.target.value)) })} />
                  ) : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
