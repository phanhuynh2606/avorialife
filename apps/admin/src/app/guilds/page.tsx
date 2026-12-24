"use client";

import { useState } from "react";
import { ADMIN_OBSERVATIONS, type AdminGuildReport } from "@avoria/contracts";
import { AdminShell } from "../../components/AdminShell";
import { CodeDetails } from "../../components/CodeDetails";
import { EmptyList } from "../../components/EmptyList";
import {
  reportNumber,
  reportTime,
  ReportTable,
} from "../../components/ReportTable";
import { Button, PageHeader, Tabs } from "../../components/ui";
import { useAdminReport } from "../../hooks/use-admin-report";

const detailViews = [
  { id: "members" as const, label: "Thành viên" },
  { id: "awards" as const, label: "Giải đã trao" },
];

export default function GuildsPage() {
  const [listPage, setListPage] = useState(1);
  const [page, setPage] = useState(1);
  const [guild, setGuild] = useState<{ id: string; name: string }>();
  const [view, setView] = useState<"members" | "awards">("members");
  const query = guild
    ? `view=${view}&guildId=${encodeURIComponent(guild.id)}&page=${page}`
    : `page=${listPage}`;
  const report = useAdminReport<AdminGuildReport>(
    `${ADMIN_OBSERVATIONS.GUILDS}?${query}`,
  );
  const { data } = report;
  const pagination = data && { page, hasMore: data.hasMore, setPage };
  return (
    <AdminShell>
      <div className="space-y-5">
        <PageHeader
          title="Hợp tác xã"
          description="Thành viên, điểm tuần hiện tại và giải đã nhận."
        >
          {guild && (
            <Button variant="outline" onClick={() => setGuild(undefined)}>
              Về danh sách
            </Button>
          )}
        </PageHeader>
        {guild && (
          <>
            <h2 className="break-words text-lg font-semibold">{guild.name}</h2>
            <Tabs
              items={detailViews}
              activeId={view}
              onChange={(id) => {
                setView(id);
                setPage(1);
              }}
            />
          </>
        )}
        {!data ? (
          <EmptyList {...report} />
        ) : data.view === "guilds" ? (
          <ReportTable
            title="Danh sách hợp tác xã"
            columns={["Hợp tác xã", "Thành viên", "Điểm tuần"]}
            pagination={{
              page: listPage,
              hasMore: data.hasMore,
              setPage: setListPage,
            }}
            rows={data.rows.map((row) => [
              <div key={row.id} className="min-w-36">
                <Button
                  size="sm"
                  variant="link"
                  className="h-auto whitespace-normal p-0 text-left"
                  onClick={() => {
                    setGuild(row);
                    setView("members");
                    setPage(1);
                  }}
                >
                  {row.name} [{row.tag}]
                </Button>
                <CodeDetails code={row.id} />
              </div>,
              reportNumber.format(row.members),
              reportNumber.format(BigInt(row.points)),
            ])}
          />
        ) : data.view === "members" ? (
          <ReportTable
            title="Thành viên"
            columns={[
              "Nhân vật",
              "Điểm đóng góp tích lũy",
              "Ngày tham gia (VN)",
            ]}
            pagination={pagination}
            rows={data.rows.map((row) => [
              row.name,
              reportNumber.format(BigInt(row.points)),
              reportTime.format(new Date(row.joinedAt)),
            ])}
          />
        ) : (
          <ReportTable
            title="Giải đã trao"
            description="Các giải đã nhận trong 90 ngày gần nhất."
            columns={[
              "Kỳ",
              "Hạng",
              "Xu vào quỹ",
              "Danh hiệu",
              "Đã nhận lúc (VN)",
            ]}
            pagination={pagination}
            rows={data.rows.map((row) => [
              <div key={row.periodKey}>
                {row.period === "weekly" ? "Giải tuần" : "Giải tháng"}
                <CodeDetails code={row.periodKey} title="Kỳ xếp hạng" />
              </div>,
              row.rank,
              reportNumber.format(row.fundXu),
              row.titleName ?? "—",
              reportTime.format(new Date(row.claimedAt)),
            ])}
          />
        )}
      </div>
    </AdminShell>
  );
}
