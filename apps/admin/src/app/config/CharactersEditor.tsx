"use client";

import React from "react";
import { useAdminStore } from "../../lib/admin-store";
import { Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui";

// Cùng hình CharactersSchema trong packages/game-config (admin không phụ thuộc gói đó; server kiểm lại khi validate/publish)
type Preset = { name: string; gender: "male" | "female"; basePreset?: string; recolor: boolean; defaultColors: Record<string, string>; priceXu: number; unlockLevel: number; enabled: boolean };
type CharactersConfig = { presets: Record<string, Preset>; defaultPreset: string; change: { costXu: number; cooldownSec: number } };

/** Bảng nhân vật chọn sẵn: giá, cấp mở, bật/tắt + luật đổi nhân vật. Sửa vào bản nháp rawConfig.characters rồi publish như domain khác. */
export function CharactersEditor() {
  const cfg = useAdminStore((s) => s.rawConfig.characters as CharactersConfig | undefined);
  if (!cfg) return <p>Chưa tải được config nhân vật.</p>;
  const save = (next: CharactersConfig) =>
    useAdminStore.setState((s) => ({ rawConfig: { ...s.rawConfig, characters: next } }));
  const setPreset = (code: string, patch: Partial<Preset>) =>
    save({ ...cfg, presets: { ...cfg.presets, [code]: { ...cfg.presets[code]!, ...patch } } });
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

  return (
    <div style={{ backgroundColor: "#FFFFFF", border: "1px solid #E3E6E1", borderRadius: 12, padding: 20, display: "grid", gap: 16 }}>
      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Nhân vật chọn sẵn</h3>
      <p style={{ margin: 0, fontSize: 13, color: "#59615A" }}>
        Thêm nhân vật gốc đặt file ở <code>public/models/characters</code>, trang phục Tiệm May đặt riêng ở <code>public/models/outfits</code> rồi khai báo trong <code>packages/game-config</code>.
        Giá 0 = miễn phí. Tắt = không hiện để chọn/mua, người đang dùng vẫn giữ.
      </p>
      <Table className="text-[13px]">
        <TableHeader>
          <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
            <TableHead className="px-3 h-10">Mã</TableHead>
            <TableHead className="px-3 h-10">Tên</TableHead>
            <TableHead className="px-3 h-10">Đổi màu</TableHead>
            <TableHead className="px-3 h-10">Giá (Xu)</TableHead>
            <TableHead className="px-3 h-10">Cấp mở</TableHead>
            <TableHead className="px-3 h-10">Đang bán</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {Object.entries(cfg.presets).map(([code, p]) => (
            <TableRow key={code}>
              <TableCell className="p-3 font-mono">
                {code}
                {code === cfg.defaultPreset ? " (mặc định)" : p.basePreset ? ` (đồ của ${p.basePreset})` : ""}
              </TableCell>
              <TableCell className="p-3">
                <Input value={p.name} onChange={(e) => setPreset(code, { name: e.target.value })} />
              </TableCell>
              <TableCell className="p-3">{p.recolor ? "Có" : "Không"}</TableCell>
              <TableCell className="p-3">
                <Input type="number" min={0} value={p.priceXu} onChange={(e) => setPreset(code, { priceXu: num(e.target.value) })} />
              </TableCell>
              <TableCell className="p-3">
                <Input type="number" min={1} value={p.unlockLevel} onChange={(e) => setPreset(code, { unlockLevel: Math.max(1, num(e.target.value)) })} />
              </TableCell>
              <TableCell className="p-3">
                <input type="checkbox" checked={p.enabled} aria-label={`Bật ${p.name}`} onChange={(e) => setPreset(code, { enabled: e.target.checked })} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13 }}>
        <label style={{ display: "grid", gap: 4 }}>
          Phí đổi nhân vật (Xu)
          <Input type="number" min={0} value={cfg.change.costXu} onChange={(e) => save({ ...cfg, change: { ...cfg.change, costXu: num(e.target.value) } })} />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          Thời gian chờ giữa 2 lần đổi (giây)
          <Input type="number" min={0} value={cfg.change.cooldownSec} onChange={(e) => save({ ...cfg, change: { ...cfg.change, cooldownSec: num(e.target.value) } })} />
        </label>
      </div>
    </div>
  );
}
