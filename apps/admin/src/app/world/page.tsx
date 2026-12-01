"use client";

import React, { useState } from "react";
import { Globe, Radio, Send, Settings, Users } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "../../components/ui";
import { cn } from "../../lib/utils";

const GATEWAY_PARAMS = [
  { label: "Sức chứa mỗi kênh", value: "200 người" },
  { label: "Ngưỡng mở kênh mới", value: "> 190 người (95%)" },
  { label: "Tốc độ di chuyển", value: "1,5 m/giây (Authoritative)" },
  { label: "Giới hạn chat", value: "5 tin / 10 giây" },
  {
    label: "Kiểm tra va chạm",
    value: "Server Grid Walkability",
    highlight: true,
  },
];

export default function WorldZonesPage() {
  const { zones, broadcastAnnouncement } = useAdminStore();
  const [broadcastTarget, setBroadcastTarget] = useState(
    "Tất cả người chơi online",
  );
  const [broadcastMessage, setBroadcastMessage] = useState("");
  const [maintenanceZones, setMaintenanceZones] = useState<
    Record<string, boolean>
  >({});

  const handleSendBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastMessage.trim()) return;
    broadcastAnnouncement(broadcastTarget, broadcastMessage.trim());
    setBroadcastMessage("");
  };

  const toggleZoneMaintenance = (zoneId: string) => {
    setMaintenanceZones((prev) => ({
      ...prev,
      [zoneId]: !prev[zoneId],
    }));
  };

  const totalCcu = zones.reduce(
    (acc, z) => acc + (maintenanceZones[z.id] ? 0 : z.ccu),
    0,
  );

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Thế giới & Quản lý Zone"
          description="Giám sát kênh Socket.IO, tải CCU từng khu vực và tham số di chuyển server-authoritative (ADR-003)."
        >
          <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5 shadow-card">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/12 text-primary">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">
                Tổng CCU trong Zone
              </div>
              <div className="text-lg font-bold tabular-nums text-foreground leading-tight">
                {totalCcu} người chơi
              </div>
            </div>
          </div>
        </PageHeader>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Cột trái: Danh sách Zone */}
          <Card className="lg:col-span-8 overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border py-4">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-primary" />
                <CardTitle>
                  Khu vực thành phố Avoria ({zones.length} zones)
                </CardTitle>
              </div>
              <span className="font-mono text-xs text-muted-foreground">
                Tick-rate 10Hz · AOI Grid
              </span>
            </CardHeader>

            <div className="divide-y divide-border/70">
              {zones.map((z) => {
                const isMaint = !!maintenanceZones[z.id];
                const ccuPercent = Math.min(
                  100,
                  Math.round((z.ccu / Math.max(1, z.maxCcu)) * 100),
                );

                return (
                  <div
                    key={z.id}
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors",
                      isMaint ? "bg-rose-500/8" : "hover:bg-muted/30",
                    )}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "text-[15px] font-semibold",
                            isMaint ? "text-rose-500" : "text-foreground",
                          )}
                        >
                          {z.name}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                            isMaint
                              ? "border-rose-500/35 bg-rose-500/15 text-rose-500"
                              : "border-emerald-500/25 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
                          )}
                        >
                          <span
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              isMaint ? "bg-rose-500" : "bg-emerald-500",
                            )}
                          />
                          {isMaint
                            ? "Đang bảo trì"
                            : `${z.channels} kênh hoạt động`}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {z.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-5 shrink-0">
                      <div className="w-28 space-y-1.5">
                        <div
                          className={cn(
                            "font-mono text-xs font-semibold tabular-nums text-right",
                            isMaint
                              ? "text-muted-foreground"
                              : "text-foreground",
                          )}
                        >
                          {isMaint ? "0" : z.ccu} / {z.maxCcu} CCU
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            style={{
                              width: isMaint ? "0%" : `${ccuPercent}%`,
                            }}
                            className={cn(
                              "h-full rounded-full transition-all",
                              ccuPercent > 80 ? "bg-amber-500" : "bg-primary",
                            )}
                          />
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant={isMaint ? "default" : "outline"}
                        size="sm"
                        onClick={() => toggleZoneMaintenance(z.id)}
                      >
                        {isMaint ? "Mở lại Zone" : "Bảo trì Zone"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Cột phải: Tham số & Phát thanh */}
          <div className="lg:col-span-4 space-y-5">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Settings className="h-4 w-4 text-primary" />
                  Tham số Gateway Realtime
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-border/70 text-xs">
                {GATEWAY_PARAMS.map((param) => (
                  <div
                    key={param.label}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <span className="text-muted-foreground">{param.label}</span>
                    <span
                      className={cn(
                        "font-mono font-semibold text-right",
                        param.highlight
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-foreground",
                      )}
                    >
                      {param.value}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Radio className="h-4 w-4 text-primary" />
                  Phát thanh toàn server
                </CardTitle>
                <CardDescription>
                  Gửi thông điệp khẩn cấp hiển thị trên banner của toàn bộ người
                  chơi đang online.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSendBroadcast} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Khu vực nhận</Label>
                    <Select
                      value={broadcastTarget}
                      onValueChange={setBroadcastTarget}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Tất cả người chơi online">
                          Tất cả người chơi online
                        </SelectItem>
                        <SelectItem value="Quảng trường trung tâm">
                          Chỉ Quảng trường trung tâm
                        </SelectItem>
                        <SelectItem value="Khu phố mua sắm">
                          Chỉ Khu phố mua sắm
                        </SelectItem>
                        <SelectItem value="Công viên Avoria">
                          Chỉ Công viên Avoria
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Nội dung thông báo</Label>
                    <Textarea
                      rows={3}
                      required
                      placeholder="VD: Máy chủ sẽ khởi động lại sau 15 phút để bảo trì định kỳ…"
                      value={broadcastMessage}
                      onChange={(e) => setBroadcastMessage(e.target.value)}
                    />
                  </div>

                  <Button type="submit" className="w-full">
                    <Send className="h-3.5 w-3.5" />
                    Gửi thông báo ngay
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
