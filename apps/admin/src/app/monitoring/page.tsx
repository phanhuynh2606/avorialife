"use client";

import React from "react";
import {
  Activity,
  Cpu,
  Database,
  HardDrive,
  Layers,
  MemoryStick,
  Server,
  Timer,
} from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { Card, CardContent, PageHeader, StatCard, Tabs } from "../../components/ui";

const SERVICES = [
  {
    name: "PostgreSQL Database",
    type: "Durable Source of Truth",
    icon: Database,
    status: "Bình thường",
    ping: "12 ms",
    uptime: "99.98%",
    usagePct: 28,
    details: "Postgres 16 · 14.2 GB used · Connections: 28/200",
  },
  {
    name: "Redis Cache & Sentinel",
    type: "Ephemeral State & Zone PubSub",
    icon: Server,
    status: "Bình thường",
    ping: "2 ms",
    uptime: "100%",
    usagePct: 21,
    details: "Cluster 6 nodes · Memory: 820 MB / 4 GB",
  },
  {
    name: "Socket.IO Realtime Gateway",
    type: "Shared City Zone Gateway",
    icon: Activity,
    status: "Hoạt động",
    ping: "42 ms",
    uptime: "99.95%",
    usagePct: 43,
    details: "Zone 1-4 · 342 active connections · Tick rate 10Hz",
  },
  {
    name: "BullMQ Worker Pool",
    type: "Background Processing Jobs",
    icon: HardDrive,
    status: "Bình thường",
    ping: "5 ms",
    uptime: "100%",
    usagePct: 12,
    details: "Concurrency: 4 · Active jobs: 2 · Failed jobs: 0",
  },
];

export default function MonitoringPage() {
  const { environment } = useAdminStore();
  const [timeRange, setTimeRange] = React.useState<"1h" | "24h" | "7d">("1h");

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title={`Giám sát hệ thống (${environment})`}
          description="Trạng thái hạ tầng, tiến trình nền và kết nối thời gian thực theo ADR-001. Tự làm mới mỗi 30 giây."
        >
          <Tabs
            items={[
              { id: "1h", label: "1 giờ" },
              { id: "24h", label: "24 giờ" },
              { id: "7d", label: "7 ngày" },
            ]}
            activeId={timeRange}
            onChange={(id) => setTimeRange(id as "1h" | "24h" | "7d")}
          />
        </PageHeader>

        {/* 4 Infrastructure Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            title="Tải CPU trung bình"
            value="18,4%"
            subtext="Tất cả 4 node ổn định"
            trend={{ text: "Ổn định", positive: true }}
            icon={<Cpu className="h-4 w-4" />}
          />
          <StatCard
            title="Bộ nhớ RAM sử dụng"
            value="3,4 / 16 GB"
            subtext="Heap Node.js 420 MB"
            icon={<MemoryStick className="h-4 w-4" />}
          />
          <StatCard
            title="Độ trễ API p95"
            value="142 ms"
            subtext="Nằm trong SLA (< 250 ms)"
            trend={{ text: "-12 ms", positive: true }}
            icon={<Timer className="h-4 w-4" />}
          />
          <StatCard
            title="BullMQ Queue Backlog"
            value="0 jobs"
            subtext="Không có tác vụ tồn đọng"
            trend={{ text: "Tốt", positive: true }}
            icon={<Layers className="h-4 w-4" />}
          />
        </div>

        {/* Services Health Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SERVICES.map((svc) => {
            const Icon = svc.icon;
            return (
              <Card
                key={svc.name}
                className="transition-colors hover:border-primary/35"
              >
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-[15px] font-semibold text-foreground truncate">
                          {svc.name}
                        </h2>
                        <p className="text-xs text-muted-foreground truncate">
                          {svc.type}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 shrink-0 rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      {svc.status}
                    </span>
                  </div>

                  <div className="rounded-lg border border-border/70 bg-muted/40 px-3.5 py-2.5 font-mono text-xs text-foreground/90">
                    {svc.details}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Tải tài nguyên hiện tại</span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {svc.usagePct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        style={{ width: `${svc.usagePct}%` }}
                        className="h-full rounded-full bg-primary"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-border/70 pt-3 text-xs text-muted-foreground">
                    <span>
                      Latency:{" "}
                      <strong className="font-mono text-foreground tabular-nums">
                        {svc.ping}
                      </strong>
                    </span>
                    <span>
                      Uptime:{" "}
                      <strong className="font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {svc.uptime}
                      </strong>
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </AdminShell>
  );
}
