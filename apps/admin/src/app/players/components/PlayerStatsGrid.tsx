"use client";

import React from "react";
import { PlayerData } from "../../../lib/admin-mock-data";
import type { PlayerDetail } from "../page";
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
  /** Chi tiết từ players/:id; null khi đang tải */
  detail: PlayerDetail | null;
  /** Lỗi tải chi tiết: hiện thay cho "đang tải" để không giống tải mãi */
  error?: string;
}

const BARN_LABELS: Record<string, string> = {
  CHICKEN: "Gà / Vịt",
  COW: "Bò",
  PIG: "Heo",
  FISH: "Ao cá",
};

// Lưới hiển thị chỉ số nhân vật, cấp độ, ví và chuồng trại (ADR-004 & ADR-005)
export function PlayerStatsGrid({
  player,
  detail,
  error,
}: PlayerStatsGridProps) {
  const xpMax = detail?.xpToNextLevel ?? 0;
  const xpPercent = Math.min(
    100,
    Math.round((player.xp / Math.max(1, xpMax)) * 100),
  );
  const barns = detail?.home?.barns ?? [];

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
            {player.xp.toLocaleString()} /{" "}
            {xpMax ? xpMax.toLocaleString() : error ? "?" : "…"}{" "}
            XP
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

        </div>

        <div className="rounded-xl border border-border/80 bg-muted/35 p-4">
          <div className="text-xs text-muted-foreground">Ô đất canh tác</div>
          <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-foreground">
            {player.plots}
          </div>

        </div>

        <div className="rounded-xl border border-border/80 bg-muted/35 p-4">
          <div className="text-xs text-muted-foreground">Nhà chính</div>
          <div className="mt-1 text-2xl font-bold tracking-tight text-foreground">
            {player.house}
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
              {!detail ? (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className={error ? "text-rose-500" : "text-muted-foreground"}
                  >
                    {error ? `Không tải được: ${error}` : "Đang tải…"}
                  </TableCell>
                </TableRow>
              ) : barns.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-muted-foreground">
                    Chưa có chuồng
                  </TableCell>
                </TableRow>
              ) : (
                barns.map((b) => (
                  <TableRow key={b.type}>
                    <TableCell className="font-semibold text-foreground">
                      {BARN_LABELS[b.type] ?? b.type}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums">{b.tier}</TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {b._count.animals}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {b.feedPortions} phần
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
