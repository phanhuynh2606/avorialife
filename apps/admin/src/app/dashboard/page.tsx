"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Coins,
  Gauge,
  History,
  Server,
  ShieldAlert,
  TrendingUp,
  Users,
} from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  StatCard,
  Tabs,
} from "../../components/ui";
import { cn } from "../../lib/utils";

type RangeKey = "today" | "7d" | "30d";

const RANGE_PRESETS: Record<
  RangeKey,
  {
    label: string;
    ccu: string;
    ccuPeak: string;
    dau: string;
    dauTrend: string;
    apiError: string;
    p95: string;
    faucet: string;
    sink: string;
    sinkRatio: number;
    peakIdx: number;
    peakHour: string;
    bars: number[];
  }
> = {
  today: {
    label: "Hôm nay",
    ccu: "342",
    ccuPeak: "Đỉnh hôm nay 518 · Mục tiêu v0.3: 1.000",
    dau: "2.184",
    dauTrend: "+6,2%",
    apiError: "0,12%",
    p95: "Ngưỡng an toàn < 1% · p95 142 ms",
    faucet: "1.824.300",
    sink: "1.641.900",
    sinkRatio: 90,
    peakIdx: 17,
    peakHour: "518 lúc 19:00",
    bars: [
      25, 20, 18, 15, 12, 14, 22, 35, 48, 60, 68, 75, 72, 70, 78, 85, 92, 100,
      95, 88, 82, 74, 65, 58,
    ],
  },
  "7d": {
    label: "7 ngày",
    ccu: "412",
    ccuPeak: "Đỉnh tuần 645 · TB 388 CCU",
    dau: "11.420",
    dauTrend: "+11,4%",
    apiError: "0,09%",
    p95: "Ngưỡng an toàn < 1% · p95 136 ms",
    faucet: "12.480.000",
    sink: "11.107.200",
    sinkRatio: 89,
    peakIdx: 19,
    peakHour: "645 cuối tuần",
    bars: [
      38, 34, 30, 28, 32, 42, 54, 62, 66, 70, 74, 80, 78, 82, 86, 88, 90, 94,
      96, 100, 92, 86, 80, 76,
    ],
  },
  "30d": {
    label: "30 ngày",
    ccu: "396",
    ccuPeak: "Đỉnh tháng 780 · Tăng trưởng đều",
    dau: "34.890",
    dauTrend: "+18,9%",
    apiError: "0,14%",
    p95: "Ngưỡng an toàn < 1% · p95 149 ms",
    faucet: "52.140.000",
    sink: "47.968.800",
    sinkRatio: 92,
    peakIdx: 21,
    peakHour: "780 đợt sự kiện",
    bars: [
      30, 35, 40, 38, 44, 48, 52, 58, 62, 64, 60, 68, 72, 75, 79, 83, 86, 84,
      90, 94, 96, 100, 93, 89,
    ],
  },
};

const SERVICES = [
  {
    name: "PostgreSQL Database",
    detail: "Primary · 42 ms ping",
    status: "Bình thường",
    tone: "ok" as const,
  },
  {
    name: "Redis Cache & PubSub",
    detail: "6 node cluster · 1,2 GB",
    status: "Bình thường",
    tone: "ok" as const,
  },
  {
    name: "Realtime Socket.IO",
    detail: "Zone City-1 · 342 CCU",
    status: "Bình thường",
    tone: "ok" as const,
  },
  {
    name: "BullMQ Worker Pool",
    detail: "4 workers · 0 failed jobs",
    status: "Bình thường",
    tone: "ok" as const,
  },
  {
    name: "Game Config Engine",
    detail: "v12 Live · ADR-026",
    status: "Đang chạy",
    tone: "info" as const,
  },
];

export default function DashboardPage() {
  const { environment, auditLogs } = useAdminStore();
  const [range, setRange] = useState<RangeKey>("today");
  const [hoveredBar, setHoveredBar] = useState<number | null>(null);

  const preset = RANGE_PRESETS[range];
  const isProd = environment === "Production";

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Tổng quan vận hành"
          description="Theo dõi tình trạng máy chủ, lưu lượng người chơi đồng thời và cân bằng kinh tế Avoria Life."
          badge={
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                isProd
                  ? "border-rose-500/30 bg-rose-500/12 text-rose-500"
                  : "border-amber-500/30 bg-amber-500/12 text-amber-600 dark:text-amber-400",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  isProd ? "bg-rose-500" : "bg-amber-500",
                )}
              />
              {environment}
            </span>
          }
        >
          <Tabs
            items={[
              { id: "today", label: "Hôm nay" },
              { id: "7d", label: "7 ngày" },
              { id: "30d", label: "30 ngày" },
            ]}
            activeId={range}
            onChange={(id) => {
              setRange(id as RangeKey);
              setHoveredBar(null);
            }}
          />
        </PageHeader>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            title="CCU hiện tại"
            value={preset.ccu}
            subtext={preset.ccuPeak}
            icon={<Users className="h-4 w-4" />}
          />
          <StatCard
            title={`DAU hoạt động (${preset.label})`}
            value={preset.dau}
            trend={{ text: `▲ ${preset.dauTrend}`, positive: true }}
            subtext="so với kỳ trước"
            icon={<TrendingUp className="h-4 w-4" />}
          />
          <StatCard
            title="Báo cáo vi phạm chờ xử lý"
            value="12"
            tone="danger"
            icon={<ShieldAlert className="h-4 w-4" />}
            footer={
              <Link
                href="/moderation"
                className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
              >
                Mở hàng chờ kiểm duyệt
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <StatCard
            title="Tỷ lệ lỗi API (5xx)"
            value={preset.apiError}
            subtext={preset.p95}
            icon={<Gauge className="h-4 w-4" />}
          />
        </div>

        {/* Hàng 1 Bento: CCU Chart (7 cols) + Service Status (5 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-7 flex flex-col">
            <CardHeader className="flex flex-row items-start justify-between gap-4 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-primary" />
                  Người chơi đồng thời (CCU)
                </CardTitle>
                <CardDescription className="mt-1">
                  Biểu đồ phân bổ theo khung giờ · Di chuột lên từng cột để xem
                  số liệu ước tính
                </CardDescription>
              </div>
              <div className="text-right shrink-0">
                <div className="text-xs font-mono font-semibold text-primary tabular-nums">
                  {hoveredBar !== null
                    ? `${String(hoveredBar).padStart(2, "0")}:00 · ~${Math.round((preset.bars[hoveredBar] ?? 0) * 5.18)} CCU`
                    : `Đỉnh ${preset.peakHour}`}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {hoveredBar !== null ? "Đang xem khung giờ" : preset.label}
                </div>
              </div>
            </CardHeader>

            <CardContent className="flex-1 flex flex-col justify-end pt-2">
              <div className="relative h-52 pt-4">
                {/* Đường lưới ngang mờ */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 top-4 bottom-0 flex flex-col justify-between"
                >
                  {[100, 75, 50, 25, 0].map((mark) => (
                    <div
                      key={mark}
                      className="border-b border-dashed border-border/60 w-full"
                    />
                  ))}
                </div>

                {/* Cột biểu đồ */}
                <div className="relative z-10 flex h-full items-end gap-1.5 px-0.5">
                  {preset.bars.map((height, idx) => {
                    const isPeak = idx === preset.peakIdx;
                    const isHovered = hoveredBar === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onMouseEnter={() => setHoveredBar(idx)}
                        onMouseLeave={() => setHoveredBar(null)}
                        onFocus={() => setHoveredBar(idx)}
                        onBlur={() => setHoveredBar(null)}
                        aria-label={`Giờ ${idx}:00, khoảng ${Math.round(height * 5.18)} CCU`}
                        className="group relative flex-1 h-full flex items-end cursor-pointer focus-visible:outline-none"
                      >
                        <span
                          style={{ height: `${height}%` }}
                          className={cn(
                            "w-full rounded-t-[4px] transition-all duration-200",
                            isPeak
                              ? "bg-primary shadow-[0_0_12px_rgba(16,185,129,0.35)]"
                              : isHovered
                                ? "bg-primary/80"
                                : "bg-primary/35 group-hover:bg-primary/75",
                          )}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between text-[11.5px] font-mono text-muted-foreground tabular-nums">
                <span>00:00</span>
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span className="font-semibold text-foreground">
                  Hiện tại ({preset.ccu})
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-5 flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Server className="h-4 w-4 text-primary" />
                  Trạng thái dịch vụ
                </CardTitle>
                <CardDescription className="mt-1">
                  Hạ tầng lõi &amp; gateway thời gian thực
                </CardDescription>
              </div>
              <Link
                href="/monitoring"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                Chi tiết
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </CardHeader>

            <CardContent className="flex-1 divide-y divide-border/70">
              {SERVICES.map((svc) => (
                <div
                  key={svc.name}
                  className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-foreground truncate">
                      {svc.name}
                    </div>
                    <div className="text-xs text-muted-foreground font-mono mt-0.5 truncate">
                      {svc.detail}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                      svc.tone === "ok"
                        ? "border-emerald-500/25 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                        : "border-sky-500/25 bg-sky-500/12 text-sky-600 dark:text-sky-400",
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        svc.tone === "ok" ? "bg-emerald-500" : "bg-sky-500",
                      )}
                    />
                    {svc.status}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Hàng 2 Bento: Economy Flow (6 cols) + Recent Audit Logs (6 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-6 flex flex-col justify-between">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Coins className="h-4 w-4 text-primary" />
                  Dòng tiền Xu ({preset.label})
                </CardTitle>
                <CardDescription className="mt-1">
                  Cân đối giữa nguồn phát hành (faucet) và tiêu thụ (sink)
                </CardDescription>
              </div>
              <Link
                href="/economy"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                Ví &amp; Ledger
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-border/80 bg-muted/40 p-3.5">
                  <div className="text-xs text-muted-foreground">
                    Xu phát ra (Nguồn)
                  </div>
                  <div className="mt-1.5 text-lg font-bold tabular-nums text-foreground">
                    {preset.faucet}
                  </div>
                </div>
                <div className="rounded-lg border border-border/80 bg-muted/40 p-3.5">
                  <div className="text-xs text-muted-foreground">
                    Xu tiêu thụ (Sink)
                  </div>
                  <div className="mt-1.5 text-lg font-bold tabular-nums text-foreground">
                    {preset.sink}
                  </div>
                </div>
                <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3.5">
                  <div className="text-xs text-emerald-700 dark:text-emerald-300">
                    Tỷ lệ Sink / Nguồn
                  </div>
                  <div className="mt-1.5 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {preset.sinkRatio}% · Cân bằng
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Mức hấp thụ kinh tế mục tiêu (85% – 95%)</span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {preset.sinkRatio}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    style={{ width: `${preset.sinkRatio}%` }}
                    className="h-full rounded-full bg-primary transition-all duration-300"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-6">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <History className="h-4 w-4 text-primary" />
                  Hoạt động quản trị gần nhất
                </CardTitle>
                <CardDescription className="mt-1">
                  Nhật ký kiểm toán bất biến mới ghi nhận
                </CardDescription>
              </div>
              <Link
                href="/access"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                Toàn bộ Audit Log
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </CardHeader>

            <CardContent className="space-y-2.5">
              {auditLogs.slice(0, 4).map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/35 px-3.5 py-2.5 transition-colors hover:bg-muted/60"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-primary/12 border border-primary/20 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-primary">
                        {log.action}
                      </span>
                      <span className="text-sm font-semibold text-foreground truncate">
                        {log.target}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground truncate">
                      {log.reason}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                    {log.time}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminShell>
  );
}
