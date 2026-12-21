"use client";

import { ledgerLabel } from "../../constants/ledger-labels";
import { CodeDetails } from "../../components/CodeDetails";
import { useEffect, useState } from "react";
import type { AdminAnalyticsOverview } from "@avoria/contracts";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { getAdminAnalytics } from "../../lib/admin-api";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
} from "../ui";

const PERIODS = [7, 30, 90] as const;
const integer = new Intl.NumberFormat("vi-VN");
const decimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("vi-VN", {
  style: "percent",
  maximumFractionDigits: 1,
});
const rateText = (value: number | null) =>
  value === null ? "Chưa đủ dữ liệu" : percent.format(value);

function Warning({ children }: { children: string }) {
  return (
    <span className="inline-flex w-fit items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/12 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
      <AlertTriangle className="h-3 w-3 shrink-0" />
      {children}
    </span>
  );
}

export function AnalyticsOverview() {
  const [days, setDays] = useState<number>(30);
  const [result, setResult] = useState<AdminAnalyticsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void getAdminAnalytics(days)
      .then((data) => {
        if (active) setResult(data);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : "Lỗi khi tải chỉ số.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [days, attempt]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Phân tích trò chơi"
        description="Chỉ tính các ngày đã kết thúc theo giờ Việt Nam (UTC+7). Dòng tiền kinh tế sử dụng cửa sổ 7 ngày gần nhất."
      >
        <Tabs
          items={PERIODS.map((p) => ({ id: String(p), label: `${p} ngày` }))}
          activeId={String(days)}
          onChange={(id) => {
            const next = Number(id);
            if (next === days) return;
            setResult(null);
            setError(null);
            setDays(next);
          }}
        />
      </PageHeader>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-400"
        >
          <span>{error}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setError(null);
              setAttempt(attempt + 1);
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Thử lại
          </Button>
        </div>
      ) : result ? (
        <AnalyticsMetrics data={result} />
      ) : (
        <div
          className="grid gap-5 xl:grid-cols-2"
          role="status"
          aria-label="Đang tải chỉ số"
        >
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-3.5 w-64 mt-1.5" />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-3/4" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function AnalyticsMetrics({ data }: { data: AdminAnalyticsOverview }) {
  const economy = data.economy;
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Hoàn thành hướng dẫn tân thủ</CardTitle>
          <CardDescription>
            Tỷ lệ trên số người đã nhận thưởng bước 1 trong kỳ.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.ftue.map((step) => {
            const pct = step.rate !== null ? Math.min(100, step.rate * 100) : 0;
            return (
              <div key={step.step} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-foreground">
                    <span className="font-mono text-xs text-muted-foreground mr-1.5">
                      {String(step.step).padStart(2, "0")}
                    </span>
                    {step.label}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">
                    <strong className="text-foreground">
                      {integer.format(step.count)}
                    </strong>{" "}
                    · {rateText(step.rate)}
                  </span>
                </div>
                {step.rate !== null && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-primary transition-all duration-300"
                    />
                  </div>
                )}
                {step.warning && <Warning>Bước cuối dưới 70%</Warning>}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Người chơi quay lại</CardTitle>
          <CardDescription>
            Mỗi mốc tính trên các nhóm đã có đủ ngày quan sát kể từ phiên đầu
            tiên ghi nhận.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mốc</TableHead>
                <TableHead>Quay lại / Đủ ngày</TableHead>
                <TableHead>Tỷ lệ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.retention.map((item) => (
                <TableRow key={item.day}>
                  <TableCell className="font-mono font-semibold text-foreground">
                    D{item.day}
                  </TableCell>
                  <TableCell className="tabular-nums font-mono text-xs text-muted-foreground">
                    {integer.format(item.count)} /{" "}
                    {integer.format(item.eligible)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2 font-semibold tabular-nums">
                      {rateText(item.rate)}
                      {item.warning && (
                        <Warning>
                          {item.day === 1 ? "Dưới 35%" : "Dưới 12%"}
                        </Warning>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tiến độ lên cấp</CardTitle>
          <CardDescription>
            Trung vị thời gian online từ cấp trước. Loại mẫu cũ tính cả giờ
            offline và mẫu thiếu nhịp kết nối.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.levels.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Chưa ghi nhận lượt lên cấp trong kỳ.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cấp</TableHead>
                  <TableHead>Người đạt</TableHead>
                  <TableHead>Trung vị</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.levels.map((level) => (
                  <TableRow key={level.level}>
                    <TableCell className="font-mono font-semibold text-primary">
                      Lv {level.level}
                    </TableCell>
                    <TableCell className="tabular-nums font-mono">
                      {integer.format(level.reached)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2 tabular-nums">
                        {level.medianSeconds === null
                          ? "Chưa đủ dữ liệu"
                          : `${decimal.format(level.medianSeconds / 60)} phút`}
                        {level.warning && (
                          <Warning>Hơn 2 lần cấp trước</Warning>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Nhiệm vụ ngày</CardTitle>
          <CardDescription>
            Tỷ lệ ngày hoạt động mà người chơi hoàn thành đủ 4 nhiệm vụ.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-xl border border-border/80 bg-muted/40 p-5 space-y-2">
            <p className="text-3xl font-bold tracking-tight tabular-nums text-foreground">
              {rateText(data.daily.rate)}
            </p>
            <p className="text-sm text-muted-foreground tabular-nums">
              {integer.format(data.daily.count)} /{" "}
              {integer.format(data.daily.activePlayerDays)} lượt người chơi theo
              ngày
            </p>
            {data.daily.warning && <Warning>Dưới 40%</Warning>}
          </div>
        </CardContent>
      </Card>

      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle>Thu nhập và câu cá trong 7 ngày</CardTitle>
          <CardDescription>
            Cấp 1–10 khi mở phiên, loại tài khoản QA đã đánh dấu. Mỗi lần đổi
            cấu hình liên quan bắt đầu một kỳ mới. Xu ròng theo sổ cái chia cho
            tổng giờ online của cả nhóm, kể cả giờ không làm hoạt động đó.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {!data.activity?.length && <p>Chưa đủ dữ liệu online.</p>}
          {data.activity?.map(
            ({ start, end, players, seconds, income, fishing: f }) => (
              <section key={String(start)} className="space-y-2 text-sm">
                <strong>
                  {new Date(start).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}{" "}
                  –{" "}
                  {new Date(end).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </strong>
                <p>
                  {players} người · {decimal.format(seconds / 3600)} giờ online
                </p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Hoạt động</TableHead>
                      <TableHead>Xu ròng</TableHead>
                      <TableHead>Xu/giờ online</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {income.map(({ label, xu, perHour }) => (
                      <TableRow key={label}>
                        <TableCell>{label}</TableCell>
                        <TableCell>{integer.format(BigInt(xu))}</TableCell>
                        <TableCell>
                          {perHour === null
                            ? "Chưa đủ dữ liệu"
                            : decimal.format(perHour)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <p>
                  Thả {f.casts} · Móc câu {f.hooked} · Kéo {f.reels} · Bắt cá{" "}
                  {f.caught}
                </p>
                <p>
                  Bắt được / thả {rateText(f.perCast)} · Bắt được / móc câu{" "}
                  {rateText(f.perHook)} (loại lượt đang chờ)
                </p>
                <p>
                  Giật sớm {f.early} · Muộn {f.late} · Đứt dây {f.snapped} · Cá
                  thoát {f.escaped} · Rác {f.junk} · Bỏ lượt {f.abandoned} ·
                  Đang chờ {f.pending}
                </p>
              </section>
            ),
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Dòng Xu trong 7 ngày</CardTitle>
          <CardDescription>
            Tổng theo lý do trong sổ cái, sau khi loại trừ giao dịch chuyển Xu
            giữa người chơi.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border/80 bg-muted/40 p-4">
              <dt className="text-xs text-muted-foreground">
                Xu sinh (Faucet)
              </dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                {integer.format(BigInt(economy.faucet))}
              </dd>
            </div>
            <div className="rounded-lg border border-border/80 bg-muted/40 p-4">
              <dt className="text-xs text-muted-foreground">Xu tiêu (Sink)</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                {integer.format(BigInt(economy.sink))}
              </dd>
            </div>
            <div className="rounded-lg border border-border/80 bg-muted/40 p-4 space-y-1.5">
              <dt className="text-xs text-muted-foreground">
                Tỷ số Xu sinh / Xu tiêu
              </dt>
              <dd className="text-2xl font-bold tabular-nums text-foreground">
                {economy.ratio === null
                  ? "Chưa có Xu tiêu"
                  : decimal.format(economy.ratio)}
              </dd>
              {economy.warning && <Warning>Vượt ngưỡng 1,3</Warning>}
            </div>
          </dl>

          {economy.reasons.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lý do</TableHead>
                  <TableHead>Xu sinh</TableHead>
                  <TableHead>Xu tiêu</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {economy.reasons.map((row) => (
                  <TableRow key={row.reason}>
                    <TableCell className="font-mono text-xs font-medium">
                      {ledgerLabel(row.reason)}<CodeDetails code={row.reason} />
                    </TableCell>
                    <TableCell className="tabular-nums font-mono text-emerald-600 dark:text-emerald-400">
                      {integer.format(BigInt(row.faucet))}
                    </TableCell>
                    <TableCell className="tabular-nums font-mono text-rose-600 dark:text-rose-400">
                      {integer.format(BigInt(row.sink))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
