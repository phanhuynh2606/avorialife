"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ADMIN_PRESENCE_HISTORY,
  type AdminPlace,
  type AdminPresenceSample,
} from "@avoria/contracts";
import { AdminShell } from "../../components/AdminShell";
import { CodeDetails } from "../../components/CodeDetails";
import { EmptyList } from "../../components/EmptyList";
import { reportTime } from "../../components/ReportTable";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  StatCard,
} from "../../components/ui";
import { useAdminReport } from "../../hooks/use-admin-report";
import { useLive } from "../../lib/use-live";

const HOUR_MS = 3_600_000;
const hourLabel = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

function PresenceHistory({
  samples,
  places,
}: {
  samples: AdminPresenceSample[];
  places: AdminPlace[];
}) {
  const [selected, setSelected] = useState("");
  if (!samples.length) return <EmptyList />;
  const end = Date.now();
  const start = end - 24 * HOUR_MS;
  const hourly = Array.from({ length: 24 }, (_, i) => ({
    at: start + (i + 1) * HOUR_MS,
    maximum: null as number | null,
  }));
  let peak: { count: number; at: number } | undefined;
  for (const sample of samples) {
    const count = selected
      ? (sample.places.find((place) => place.id === selected)?.online ?? 0)
      : sample.total;
    const bucket = hourly[Math.floor((sample.at - start) / HOUR_MS)];
    if (!bucket) continue;
    bucket.maximum = Math.max(bucket.maximum ?? 0, count);
    if (!peak || count > peak.count) peak = { count, at: sample.at };
  }
  return (
    <div className="space-y-4">
      <label className="grid max-w-xs gap-1 text-sm">
        Nơi theo dõi
        <select
          className="min-w-0 rounded-md border border-input bg-background p-2"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">Toàn thế giới</option>
          {places.map((place) => (
            <option key={place.id} value={place.id}>
              {place.name}
            </option>
          ))}
        </select>
      </label>
      {peak ? (
        <p className="text-sm">
          Đỉnh 24 giờ <strong>{peak.count} người</strong> ·{" "}
          {reportTime.format(peak.at)}
        </p>
      ) : (
        <EmptyList />
      )}
      <div aria-hidden="true">
        <div className="flex h-24 items-end gap-1 border-b border-border">
          {hourly.map(({ at, maximum }) => (
            <div
              key={at}
              title={`Đến ${hourLabel.format(at)} · ${maximum === null ? "Chưa có mẫu" : `${maximum} người`}`}
              className={`min-w-0 flex-1 rounded-t ${maximum === null ? "bg-muted" : "bg-primary/75"}`}
              style={{
                height:
                  maximum === null
                    ? 2
                    : `max(4px, ${(100 * maximum) / Math.max(peak?.count ?? 0, 1)}%)`,
              }}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-muted-foreground">
          <span>24 giờ trước</span>
          <span>Hiện tại</span>
        </div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">
          Xem đỉnh từng giờ
        </summary>
        <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {hourly.map(({ at, maximum }) => (
            <div key={at}>
              <dt className="text-xs text-muted-foreground">
                Đến {hourLabel.format(at)}
              </dt>
              <dd>{maximum === null ? "Chưa có mẫu" : `${maximum} người`}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}

export default function WorldZonesPage() {
  const { live, error } = useLive();
  const history = useAdminReport<AdminPresenceSample[]>(
    ADMIN_PRESENCE_HISTORY,
    HOUR_MS / 12,
  );
  const places = new Map(live?.places.map((place) => [place.id, place]));
  for (const sample of history.data ?? []) {
    for (const place of sample.places) {
      if (!places.has(place.id)) places.set(place.id, { ...place, online: 0 });
    }
  }
  const all = [...places.values()];
  const active = all
    .filter((place) => place.online > 0)
    .sort((a, b) => b.online - a.online);
  const empty = all.filter((place) => place.online === 0);

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Thế giới & Khu vực"
          description="Cập nhật mỗi 15 giây. Số ở vườn ước tính từ hoạt động trong 90 giây gần nhất."
        />
        {error && <EmptyList error={error} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard
            title="Đang trực tuyến"
            value={live?.online?.total ?? (live ? "Không có số liệu" : "…")}
          />
          <StatCard
            title="Đang ở trong nhà hoặc tiệm"
            value={live?.online?.indoors ?? (live ? "Không có số liệu" : "…")}
          />
        </div>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Người chơi theo nơi</CardTitle>
            </CardHeader>
            <CardContent>
              {!live?.online ? (
                <EmptyList
                  loading={!live && !error}
                  error={live ? "Chưa đọc được số người trực tuyến." : error}
                />
              ) : (
                <>
                  {active.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      Hiện không có người chơi trực tuyến.
                    </p>
                  )}
                  <ul className="divide-y divide-border">
                    {active.map((place) => (
                      <li
                        key={place.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-sm"
                      >
                        <div className="min-w-0 font-medium">
                          {place.name}
                          <CodeDetails code={place.id} title="Mã khu vực" />
                        </div>
                        <span className="shrink-0 tabular-nums">
                          {place.online} người
                        </span>
                      </li>
                    ))}
                  </ul>
                  {empty.length > 0 && (
                    <details className="mt-3 rounded-lg border border-border p-3 text-sm">
                      <summary className="cursor-pointer">
                        Nơi đang trống ({empty.length})
                      </summary>
                      <ul className="mt-2 grid gap-2 text-muted-foreground sm:grid-cols-2">
                        {empty.map((place) => (
                          <li key={place.id}>
                            {place.name}
                            <CodeDetails code={place.id} title="Mã khu vực" />
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              )}
            </CardContent>
          </Card>
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>24 giờ gần nhất</CardTitle>
              <CardDescription>
                Lấy mẫu mỗi 5 phút. Mỗi cột là số người cao nhất của một giờ.
                Giờ Việt Nam.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {history.data ? (
                <PresenceHistory samples={history.data} places={all} />
              ) : (
                <EmptyList {...history} />
              )}
            </CardContent>
          </Card>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Tham số di chuyển</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {live ? (
                <dl className="grid grid-cols-2 gap-2">
                  <dt>Tốc độ đi bộ</dt>
                  <dd>{live.world.walkSpeed} m/giây</dd>
                  <dt>Tốc độ chạy</dt>
                  <dd>{live.world.runSpeed} m/giây</dd>
                  <dt>Kích thước ô quan sát</dt>
                  <dd>{live.world.aoiCellSize} m</dd>
                  <dt>Vùng đệm chuyển kênh</dt>
                  <dd>± {live.world.zoneSwitchMargin} m</dd>
                </dl>
              ) : (
                <EmptyList loading={!error} error={error} />
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Thông báo toàn máy chủ</CardTitle>
              <CardDescription>
                Gửi thông báo, thư kèm quà và lịch bảo trì ở trang Vận hành.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/ops">Mở trang Vận hành</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminShell>
  );
}
