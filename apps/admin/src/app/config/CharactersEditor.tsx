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
  Label,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui";

// Cùng hình CharactersSchema trong packages/game-config (admin không phụ thuộc gói đó; server kiểm lại khi validate/publish)
type Preset = {
  name: string;
  gender: "male" | "female";
  basePreset?: string;
  recolor: boolean;
  defaultColors: Record<string, string>;
  priceXu: number;
  unlockLevel: number;
  enabled: boolean;
};
type CharactersConfig = {
  presets: Record<string, Preset>;
  defaultPreset: string;
  change: { costXu: number; cooldownSec: number };
};

/** Bảng nhân vật chọn sẵn: giá, cấp mở, bật/tắt + luật đổi nhân vật. */
export function CharactersEditor() {
  const cfg = useAdminStore(
    (s) => s.rawConfig.characters as CharactersConfig | undefined,
  );
  if (!cfg) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          Chưa tải được config nhân vật.
        </CardContent>
      </Card>
    );
  }
  const save = (next: CharactersConfig) =>
    useAdminStore.setState((s) => ({
      rawConfig: { ...s.rawConfig, characters: next },
    }));
  const setPreset = (code: string, patch: Partial<Preset>) =>
    save({
      ...cfg,
      presets: { ...cfg.presets, [code]: { ...cfg.presets[code]!, ...patch } },
    });
  const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

  return (
    <Card>
      <CardHeader className="border-b border-border pb-4">
        <CardTitle>Nhân vật chọn sẵn</CardTitle>
        <CardDescription>
          Thêm nhân vật gốc tại{" "}
          <code className="font-mono text-foreground">
            public/models/characters
          </code>
          , trang phục Tiệm May tại{" "}
          <code className="font-mono text-foreground">
            public/models/outfits
          </code>
          . Giá 0 = miễn phí. Tắt = ẩn khỏi danh sách chọn/mua.
        </CardDescription>
      </CardHeader>

      <CardContent className="p-5 space-y-5">
        <div className="rounded-xl border border-border overflow-hidden">
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow>
                <TableHead>Mã</TableHead>
                <TableHead>Tên</TableHead>
                <TableHead>Đổi màu</TableHead>
                <TableHead>Giá (Xu)</TableHead>
                <TableHead>Cấp mở</TableHead>
                <TableHead>Đang bán</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Object.entries(cfg.presets).map(([code, p]) => (
                <TableRow key={code}>
                  <TableCell className="font-mono text-xs">
                    {code}
                    {code === cfg.defaultPreset
                      ? " (mặc định)"
                      : p.basePreset
                        ? ` (đồ của ${p.basePreset})`
                        : ""}
                  </TableCell>
                  <TableCell>
                    <Input
                      value={p.name}
                      onChange={(e) =>
                        setPreset(code, { name: e.target.value })
                      }
                    />
                  </TableCell>
                  <TableCell>{p.recolor ? "Có" : "Không"}</TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min={0}
                      value={p.priceXu}
                      onChange={(e) =>
                        setPreset(code, { priceXu: num(e.target.value) })
                      }
                      className="font-mono tabular-nums"
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min={1}
                      value={p.unlockLevel}
                      onChange={(e) =>
                        setPreset(code, {
                          unlockLevel: Math.max(1, num(e.target.value)),
                        })
                      }
                      className="font-mono tabular-nums"
                    />
                  </TableCell>
                  <TableCell>
                    <input
                      type="checkbox"
                      checked={p.enabled}
                      aria-label={`Bật ${p.name}`}
                      onChange={(e) =>
                        setPreset(code, { enabled: e.target.checked })
                      }
                      className="h-4 w-4 accent-primary cursor-pointer"
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-wrap gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Phí đổi nhân vật (Xu)</Label>
            <Input
              type="number"
              min={0}
              value={cfg.change.costXu}
              onChange={(e) =>
                save({
                  ...cfg,
                  change: { ...cfg.change, costXu: num(e.target.value) },
                })
              }
              className="w-48 font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">
              Thời gian chờ giữa 2 lần đổi (giây)
            </Label>
            <Input
              type="number"
              min={0}
              value={cfg.change.cooldownSec}
              onChange={(e) =>
                save({
                  ...cfg,
                  change: { ...cfg.change, cooldownSec: num(e.target.value) },
                })
              }
              className="w-48 font-mono tabular-nums"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
