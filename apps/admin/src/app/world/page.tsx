"use client";

import { CodeDetails } from "../../components/CodeDetails";
import Link from "next/link";
import { Globe, Radio, Settings, Users } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
} from "../../components/ui";
import { useLive } from "../../lib/use-live";

export default function WorldZonesPage() {
  const { live, error } = useLive();
  // Số online đếm từ key presence:* (TTL 60 giây) nên người vừa thoát còn hiện tối đa 1 phút
  const params = live
    ? [
        { label: "Tốc độ đi bộ", value: `${live.world.walkSpeed} m/giây` },
        { label: "Tốc độ chạy (Shift)", value: `${live.world.runSpeed} m/giây` },
        { label: "Kích thước ô quan sát", value: `${live.world.aoiCellSize} m` },
        { label: "Vùng đệm chuyển khu vực", value: `± ${live.world.zoneSwitchMargin} m` },
      ]
    : [];

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Thế giới & Khu vực"
          description="Số người trực tuyến theo khu vực được cập nhật mỗi 15 giây. Người vừa rời đi có thể còn được tính trong một phút."
        >
          <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 shadow-card">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Đang online</div>
              <div className="text-lg font-bold tabular-nums text-foreground leading-tight">
                {live ? `${live.online.total} người chơi` : "…"}
              </div>
            </div>
          </div>
        </PageHeader>

        {error && <p role="alert" className="text-sm text-rose-500">{error}</p>}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <Card className="lg:col-span-8 overflow-hidden">
            <CardHeader className="flex flex-row items-center gap-2 border-b border-border py-4">
              <Globe className="h-4 w-4 text-primary" />
              <CardTitle>Khu vực ({live?.zones.length ?? 0})</CardTitle>
            </CardHeader>
            <div className="divide-y divide-border/70">
              {live?.zones.map((z) => (
                <div key={z.id} className="flex items-center justify-between gap-4 px-5 py-4">
                  <div>
                    <div className="text-[15px] font-semibold text-foreground">{z.name}</div>
                    <CodeDetails code={z.id} title="Mã khu vực" />
                  </div>
                  <div className="font-mono text-sm font-semibold tabular-nums text-foreground">
                    {z.online} online
                  </div>
                </div>
              ))}
              {live && (
                <div className="px-5 py-3 text-xs text-muted-foreground">
                  Trong đó {live.online.indoors} người đang ở trong nhà/tiệm.
                </div>
              )}
            </div>
          </Card>

          <div className="lg:col-span-4 space-y-5">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Settings className="h-4 w-4 text-primary" />
                  Tham số di chuyển
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-border/70 text-xs">
                {params.map((p) => (
                  <div key={p.label} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="text-muted-foreground">{p.label}</span>
                    <span className="font-mono font-semibold text-foreground">{p.value}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Radio className="h-4 w-4 text-primary" />
                  Thông báo toàn server
                </CardTitle>
                <CardDescription>
                  Gửi thông báo, thư kèm quà và lịch bảo trì ở trang Vận hành.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild className="w-full">
                  <Link href="/ops">Mở trang Vận hành</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
