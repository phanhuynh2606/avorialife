"use client";

import React from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { PageHeader, Tabs, StatCard } from "../../components/ui";
import { Activity, Database, Server, HardDrive } from "lucide-react";

export default function MonitoringPage() {
  const { environment } = useAdminStore();
  const [timeRange, setTimeRange] = React.useState<"1h" | "24h" | "7d">("1h");

  const services = [
    {
      name: "PostgreSQL Database",
      type: "Durable Source of Truth",
      icon: Database,
      status: "Bình thường",
      ping: "12 ms",
      uptime: "99.98%",
      details: "Postgres 16 · 14.2 GB used · Connections: 28/200",
      statusColor: "#14502F",
      statusBg: "#E5F1EA",
    },
    {
      name: "Redis Cache & Sentinel",
      type: "Ephemeral State & Zone PubSub",
      icon: Server,
      status: "Bình thường",
      ping: "2 ms",
      uptime: "100%",
      details: "Cluster 6 nodes · Memory: 820 MB / 4 GB",
      statusColor: "#14502F",
      statusBg: "#E5F1EA",
    },
    {
      name: "Socket.IO Realtime Gateway",
      type: "Shared City Zone Gateway",
      icon: Activity,
      status: "Hoạt động",
      ping: "42 ms",
      uptime: "99.95%",
      details: "Zone 1-4 · 342 active connections · Tick rate 10Hz",
      statusColor: "#14502F",
      statusBg: "#E5F1EA",
    },
    {
      name: "BullMQ Worker Pool",
      type: "Background Processing Jobs",
      icon: HardDrive,
      status: "Bình thường",
      ping: "5 ms",
      uptime: "100%",
      details: "Concurrency: 4 · Active jobs: 2 · Failed jobs: 0",
      statusColor: "#14502F",
      statusBg: "#E5F1EA",
    },
  ];

  return (
    <AdminShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
        {/* Header & Tabs */}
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
            onChange={(id) => setTimeRange(id as any)}
          />
        </PageHeader>

        {/* 4 Infrastructure Metrics dùng StatCard */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px" }}>
          <StatCard
            title="Tải CPU Trung bình"
            value="18,4%"
            subtext="Tất cả 4 node CPU ổn định"
            trend={{ text: "Ổn định", positive: true }}
          />
          <StatCard
            title="Bộ nhớ RAM sử dụng"
            value="3.4 / 16 GB"
            subtext="Heap Node.js 420 MB"
          />
          <StatCard
            title="Độ trễ API p95"
            value="142 ms"
            subtext="Nằm trong SLA (< 250ms)"
            trend={{ text: "-12ms", positive: true }}
          />
          <StatCard
            title="BullMQ Queue Backlog"
            value="0 jobs"
            subtext="Không bị tắc nghẽn"
            trend={{ text: "Tốt", positive: true }}
          />
        </div>

        {/* Services Health Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "16px" }}>
          {services.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.name}
                style={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E3E6E1",
                  borderRadius: "12px",
                  padding: "20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <div
                      style={{
                        width: "38px",
                        height: "38px",
                        borderRadius: "8px",
                        backgroundColor: "#EEF1EC",
                        color: "#161A17",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon width={18} height={18} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "15px", color: "#161A17" }}>{s.name}</div>
                      <div style={{ fontSize: "12px", color: "#59615A" }}>{s.type}</div>
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 600,
                      padding: "3px 8px",
                      borderRadius: "999px",
                      backgroundColor: s.statusBg,
                      color: s.statusColor,
                    }}
                  >
                    {s.status}
                  </span>
                </div>

                <div style={{ borderTop: "1px solid #EEF1EC", paddingTop: "12px", fontSize: "13px", color: "#3F4741" }}>
                  {s.details}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "#59615A" }}>
                  <span>Latency: <b>{s.ping}</b></span>
                  <span>Uptime: <b>{s.uptime}</b></span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AdminShell>
  );
}
