"use client";

import { auditLabel, auditTarget } from "../../constants/audit-labels";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { AdminAnalyticsOverview } from "@avoria/contracts";
import {
  ArrowUpRight,
  Coins,
  Database,
  History,
  Server,
  ShieldAlert,
  Users,
} from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { adminApi, getAdminAnalytics } from "../../lib/admin-api";
import { useLive } from "../../lib/use-live";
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

const RANGES = [
  { id: "1", label: "Hôm nay" },
  { id: "7", label: "7 ngày" },
  { id: "30", label: "30 ngày" },
];
const num = (v: string | number) => Number(v).toLocaleString("vi-VN");

export default function DashboardPage() {
  const { auditLogs, user, loadErrors, accessDenied, loading } = useAdminStore();
  const { live } = useLive();
  const [days, setDays] = useState("1");
  const [stats, setStats] = useState<AdminAnalyticsOverview | null>(null);
  const [statsError, setStatsError] = useState("");
  const [pendingReports, setPendingReports] = useState<number | null>(null);

  useEffect(() => {
    adminApi<{ total: number }>("reports?state=PENDING&limit=1")
      .then((r) => setPendingReports(r.total))
      .catch(() => setPendingReports(null));
  }, []);

  useEffect(() => {
    // analytics.read chỉ cấp cho Owner; vai trò khác thấy lời nhắn thay vì số giả
    setStats(null);
    getAdminAnalytics(Number(days))
      .then((s) => (setStats(s), setStatsError("")))
      .catch((e) => setStatsError(e instanceof Error ? e.message : "Không tải được"));
  }, [days]);

  const label = RANGES.find((r) => r.id === days)!.label;
  const eco = stats?.economy;

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Tổng quan vận hành"
          description={`Xin chào ${user?.name ?? "Admin"}. Số liệu theo kỳ đã chọn.`}
        >
          <Tabs items={RANGES} activeId={days} onChange={setDays} />
        </PageHeader>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            title="Đang online"
            value={live?.online?.total ?? (live ? "Không có số liệu" : "…")}
            subtext={live?.places.filter((place) => place.online > 0)
              .sort((a, b) => b.online - a.online).slice(0, 3)
              .map((place) => `${place.name} ${place.online}`).join(" · ") ?? ""}
            icon={<Users className="h-4 w-4" />}
          />
          <StatCard
            title={`Lượt người chơi hoạt động (${label})`}
            value={stats ? num(stats.daily.activePlayerDays) : "…"}
            subtext="Tổng số người × ngày có hoạt động"
            icon={<History className="h-4 w-4" />}
          />
          <StatCard
            title="Báo cáo vi phạm chờ xử lý"
            value={pendingReports ?? "…"}
            tone={pendingReports ? "danger" : undefined}
            icon={<ShieldAlert className="h-4 w-4" />}
            footer={
              <Link href="/moderation" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                Mở hàng chờ kiểm duyệt
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <StatCard
            title="Postgres / Redis"
            value={live ? `${live.db.ok ? `${live.db.ms} ms` : "Lỗi"} / ${live.redis.ok ? `${live.redis.ms} ms` : "Lỗi"}` : "…"}
            subtext="Thời gian phản hồi lúc tải trang"
            icon={live?.db.ok && live.redis.ok ? <Database className="h-4 w-4" /> : <Server className="h-4 w-4" />}
            footer={
              <Link href="/monitoring" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                Xem giám sát
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-6">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-primary" />
                Dòng tiền Xu ({label})
              </CardTitle>
              <CardDescription>Xu vào ví (faucet) và Xu rời ví (sink) theo sổ cái.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {statsError && <p className="text-muted-foreground">{statsError}</p>}
              {eco && (
                <>
                  <div className="flex justify-between"><span className="text-muted-foreground">Faucet</span><span className="font-mono font-semibold">{num(eco.faucet)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Sink</span><span className="font-mono font-semibold">{num(eco.sink)}</span></div>
                  <div className="flex justify-between">
                    {/* ratio = faucet / sink do API tính; > 1 là Xu đang phình */}
                    <span className="text-muted-foreground">Faucet / Sink</span>
                    <span className={eco.warning ? "font-mono font-semibold text-rose-500" : "font-mono font-semibold"}>
                      {eco.ratio === null ? "—" : eco.ratio.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <Link href="/analytics" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                    Chi tiết theo nguồn
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-6">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="flex items-center gap-2">
                <History className="h-4 w-4 text-primary" />
                Thao tác Admin gần đây
              </CardTitle>
              <Link href="/access" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                Toàn bộ nhật ký
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {!loading && !accessDenied.includes("Nhật ký") && !loadErrors.includes("Nhật ký") && auditLogs.length === 0 && <p className="text-sm text-muted-foreground">Chưa có thao tác nào.</p>}
              {auditLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/35 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-primary/12 border border-primary/20 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-primary">{auditLabel(log.action)}</span>
                      <span className="text-sm font-semibold text-foreground truncate">{auditTarget(log.target)}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground truncate">{log.reason}</p>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{log.time}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminShell>
  );
}
