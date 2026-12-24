"use client";

import { Activity, Cpu, Database, MemoryStick, Server, Users } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { WorkerQueuesPanel } from "../../components/ops/WorkerQueuesPanel";
import { useAdminStore } from "../../lib/admin-store";
import { useLive } from "../../lib/use-live";
import { PageHeader, StatCard } from "../../components/ui";

const fmtUptime = (s: number) => {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d} ngày ${h} giờ` : h ? `${h} giờ ${m} phút` : `${m} phút`;
};

export default function MonitoringPage() {
  const { user } = useAdminStore();
  const { live, error } = useLive();
  const health = (s: { ok: boolean; ms: number | null } | undefined) =>
    !s ? "…" : s.ok ? `${s.ms} ms` : "Mất kết nối";

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Giám sát hệ thống"
          description="Số đo được làm mới mỗi 15 giây. Chưa có lịch sử theo thời gian."
        />

        {error && <p role="alert" className="text-sm text-rose-500">{error}</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          <StatCard
            title="PostgreSQL"
            value={health(live?.db)}
            subtext="Thời gian chạy SELECT 1"
            trend={live ? { text: live.db.ok ? "Hoạt động" : "Lỗi", positive: live.db.ok } : undefined}
            icon={<Database className="h-4 w-4" />}
          />
          <StatCard
            title="Redis"
            value={health(live?.redis)}
            subtext="Thời gian PING"
            trend={live ? { text: live.redis.ok ? "Hoạt động" : "Lỗi", positive: live.redis.ok } : undefined}
            icon={<Server className="h-4 w-4" />}
          />
          <StatCard
            title="Người chơi online"
            value={live?.online ? String(live.online.total) : live ? "Không có số liệu" : "…"}
            subtext="Người vừa thoát có thể còn được tính trong 60 giây"
            icon={<Users className="h-4 w-4" />}
          />
          <StatCard
            title="Tải CPU máy chủ (1 phút)"
            value={live ? String(live.api.load1) : "…"}
            subtext={live ? `${live.api.cpus} nhân · tải ≥ số nhân là quá tải` : ""}
            icon={<Cpu className="h-4 w-4" />}
          />
          <StatCard
            title="RAM máy chủ"
            value={live ? `${((live.api.memTotalMb - live.api.memFreeMb) / 1024).toFixed(1)} / ${(live.api.memTotalMb / 1024).toFixed(1)} GB` : "…"}
            subtext={live ? `Tiến trình API ${live.api.rssMb} MB (heap ${live.api.heapMb} MB)` : ""}
            icon={<MemoryStick className="h-4 w-4" />}
          />
          <StatCard
            title="API đã chạy"
            value={live ? fmtUptime(live.api.uptimeSec) : "…"}
            subtext="Từ lần khởi động/deploy gần nhất"
            icon={<Activity className="h-4 w-4" />}
          />
        </div>

        {/* ops.manage chỉ cho Owner/Operator: vai trò Support gọi API sẽ bị 403 */}
        {user && user.role !== "Support" && <WorkerQueuesPanel />}
      </div>
    </AdminShell>
  );
}
