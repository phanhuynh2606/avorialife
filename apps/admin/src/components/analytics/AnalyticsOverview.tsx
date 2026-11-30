"use client";

import { useEffect, useState } from "react";
import type { AdminAnalyticsOverview } from "@avoria/contracts";
import { getAdminAnalytics } from "../../lib/admin-api";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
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
    <span className="inline-flex w-fit rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950">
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
        if (active)
          setError(
            reason instanceof Error ? reason.message : "Lỗi khi tải chỉ số.",
          );
      });
    return () => {
      active = false;
    };
  }, [days, attempt]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Phân tích trò chơi
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Chỉ tính các ngày đã kết thúc theo giờ Việt Nam. Kinh tế dùng 7 ngày
            gần nhất.
          </p>
        </div>
        <div
          className="flex gap-1"
          role="group"
          aria-label="Khoảng thời gian báo cáo"
        >
          {PERIODS.map((period) => (
            <Button
              key={period}
              size="sm"
              variant={days === period ? "default" : "outline"}
              aria-pressed={days === period}
              onClick={() => {
                if (days === period) return;
                setResult(null);
                setError(null);
                setDays(period);
              }}
            >
              {period} ngày
            </Button>
          ))}
        </div>
      </header>
      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg border p-4"
        >
          <p>{error}</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setError(null);
              setAttempt(attempt + 1);
            }}
          >
            Thử lại
          </Button>
        </div>
      ) : result ? (
        <AnalyticsMetrics data={result} />
      ) : (
        <p className="text-sm text-muted-foreground" role="status">
          Đang tải chỉ số…
        </p>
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
          <h2 className="text-lg font-semibold">Hoàn thành tân thủ</h2>
          <CardDescription>
            Tỷ lệ trên số người đã nhận thưởng bước 1 trong kỳ.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.ftue.map((step) => (
            <div key={step.step} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {step.step}. {step.label}
                </span>
                <span className="tabular-nums">
                  {integer.format(step.count)} · {rateText(step.rate)}
                </span>
              </div>
              {step.rate !== null && (
                <progress
                  className="block h-2 w-full accent-emerald-700"
                  value={step.rate}
                  max={1}
                  aria-label={step.label}
                />
              )}
              {step.warning && <Warning>Bước cuối dưới 70%</Warning>}
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Người chơi quay lại</h2>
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
                <TableHead>Quay lại / đủ ngày</TableHead>
                <TableHead>Tỷ lệ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.retention.map((item) => (
                <TableRow key={item.day}>
                  <TableCell className="font-medium">D{item.day}</TableCell>
                  <TableCell className="tabular-nums">
                    {integer.format(item.count)} /{" "}
                    {integer.format(item.eligible)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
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
          <h2 className="text-lg font-semibold">Tiến độ lên cấp</h2>
          <CardDescription>
            Thời gian trung vị từ cấp trước theo đồng hồ thực, gồm cả thời gian
            offline.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.levels.length === 0 ? (
            <p className="text-sm text-muted-foreground">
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
                    <TableCell>{level.level}</TableCell>
                    <TableCell className="tabular-nums">
                      {integer.format(level.reached)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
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
          <h2 className="text-lg font-semibold">Nhiệm vụ ngày</h2>
          <CardDescription>
            Tỷ lệ ngày hoạt động mà người chơi hoàn thành đủ 4 nhiệm vụ.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-2xl font-semibold tabular-nums">
            {rateText(data.daily.rate)}
          </p>
          <p className="text-sm text-muted-foreground">
            {integer.format(data.daily.count)} /{" "}
            {integer.format(data.daily.activePlayerDays)} lượt người chơi theo
            ngày
          </p>
          {data.daily.warning && <Warning>Dưới 40%</Warning>}
        </CardContent>
      </Card>
      <Card className="xl:col-span-2">
        <CardHeader>
          <h2 className="text-lg font-semibold">Dòng Xu trong 7 ngày</h2>
          <CardDescription>
            Tổng theo lý do trong sổ cái, sau khi loại chuyển Xu giữa người
            chơi.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-muted-foreground">Xu sinh</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {integer.format(BigInt(economy.faucet))}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Xu tiêu</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {integer.format(BigInt(economy.sink))}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                Xu sinh / Xu tiêu
              </dt>
              <dd className="text-xl font-semibold tabular-nums">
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
                    <TableCell>{row.reason}</TableCell>
                    <TableCell className="tabular-nums">
                      {integer.format(BigInt(row.faucet))}
                    </TableCell>
                    <TableCell className="tabular-nums">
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
