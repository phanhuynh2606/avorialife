"use client";

import React from "react";
import { PlayerData } from "../../../lib/admin-mock-data";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../../components/ui";

interface PlayerStatsGridProps {
  player: PlayerData;
}

// Lưới hiển thị chỉ số nhân vật, cấp độ, ví và chuồng trại (ADR-004 & ADR-005)
export function PlayerStatsGrid({ player }: PlayerStatsGridProps) {
  const xpPercent = Math.min(
    100,
    Math.round((player.xp / Math.max(1, player.xpMax)) * 100),
  );

  return (
    <div className="space-y-6">
      {/* 6 Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-border/80 bg-muted/35 p-4">
          <div className="text-xs text-muted-foreground">Cấp độ</div>
          <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-foreground">
            Lv {player.level}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              style={{ width: `${xpPercent}%` }}
              className="h-full rounded-full bg-primary"
            />
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
            {player.xp.toLocaleString()} / {player.xpMax.toLocaleString()} XP
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-muted/35 p-4">
          <div className="text-xs text-muted-foreground">Số dư Xu</div>
          <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-foreground">
            {player.xu.toLocaleString()}
          </div>
          <div className="mt-1.5 text-[11px] text-muted-foreground">
            Ví người chơi
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-muted/35 p-4">
          <div className="text-xs text-muted-foreground">Lượng (gems)</div>
          <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-sky-600 dark:text-sky-400">
            {(player.gems ?? player.ruby).toLocaleString()}
          </div>
          <div className="mt-1.5 text-[11px] text-muted-foreground">
            Tiền tệ cao cấp
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-muted/35 p-4">
          <div className="text-xs text-muted-foreground">Thể lực</div>
          <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-foreground">
            {player.energy} / {player.energyMax}
          </div>
          <div className="mt-1.5 text-[11px] text-muted-foreground">
            Hồi 1 điểm / 5 phút
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-muted/35 p-4">
          <div className="text-xs text-muted-foreground">Ô đất canh tác</div>
          <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-foreground">
            {player.plots}
          </div>
          <div className="mt-1.5 text-[11px] text-muted-foreground">
            Giới hạn theo cấp độ
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-muted/35 p-4">
          <div className="text-xs text-muted-foreground">Nhà chính</div>
          <div className="mt-1 text-2xl font-bold tracking-tight text-foreground">
            {player.house}
          </div>
          <div className="mt-1.5 text-[11px] text-muted-foreground">
            Rương chứa 40 ô
          </div>
        </div>
      </div>

      {/* Livestock Overview Table */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-foreground">
          Chuồng trại &amp; Chăn nuôi
        </h3>
        <div className="rounded-xl border border-border overflow-hidden">
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow>
                <TableHead>Chuồng</TableHead>
                <TableHead>Bậc</TableHead>
                <TableHead>Số con</TableHead>
                <TableHead>Máng ăn</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-semibold text-foreground">
                  Gà / Vịt
                </TableCell>
                <TableCell className="font-mono tabular-nums">2</TableCell>
                <TableCell className="font-mono tabular-nums">6 / 6</TableCell>
                <TableCell className="text-emerald-600 dark:text-emerald-400 font-medium">
                  9 / 12 phần (Đầy đủ)
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold text-foreground">
                  Bò sữa
                </TableCell>
                <TableCell className="font-mono tabular-nums">1</TableCell>
                <TableCell className="font-mono tabular-nums">4 / 4</TableCell>
                <TableCell className="text-amber-600 dark:text-amber-400 font-semibold">
                  3 / 8 phần (Sắp hết)
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold text-foreground">
                  Heo thịt
                </TableCell>
                <TableCell className="font-mono tabular-nums">1</TableCell>
                <TableCell className="font-mono tabular-nums">2 / 4</TableCell>
                <TableCell className="text-muted-foreground tabular-nums">
                  8 / 16 phần
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
