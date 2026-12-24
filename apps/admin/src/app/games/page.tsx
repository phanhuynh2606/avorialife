"use client";

import Link from "next/link";
import { ADMIN_OBSERVATIONS, type AdminGamesReport } from "@avoria/contracts";
import { AdminShell } from "../../components/AdminShell";
import { CodeDetails } from "../../components/CodeDetails";
import { EmptyList } from "../../components/EmptyList";
import { reportNumber, ReportTable } from "../../components/ReportTable";
import { PageHeader } from "../../components/ui";
import { useAdminReport } from "../../hooks/use-admin-report";

export default function GamesPage() {
  const report = useAdminReport<AdminGamesReport>(ADMIN_OBSERVATIONS.GAMES);
  const { data } = report;
  return (
    <AdminShell>
      <div className="space-y-5">
        <PageHeader
          title="Trò chơi và bảng xếp hạng"
          description="Ván trong 7 ngày gần nhất và thứ hạng tuần hiện tại."
        >
          <Link href="/analytics" className="text-sm text-primary underline">
            Phân tích dòng Xu
          </Link>
        </PageHeader>
        {!data ? (
          <EmptyList {...report} />
        ) : (
          <>
            <ReportTable
              title="Số ván theo trò"
              description="Xếp theo ván miễn phí bỏ dở. Cột Gián đoạn đếm ván Xu do máy chủ dừng. Ván miễn phí có dữ liệu từ khi bắt đầu theo dõi."
              columns={["Trò chơi", "Số ván", "Bỏ dở", "Gián đoạn"]}
              rows={data.games.map(
                ({ code, name, played, forfeited, refunded }) => [
                  <div key={code} className="min-w-28 font-medium">
                    {name}
                    <CodeDetails code={code} />
                  </div>,
                  reportNumber.format(played),
                  reportNumber.format(forfeited),
                  reportNumber.format(refunded),
                ],
              )}
            />
            <div className="grid gap-5 xl:grid-cols-2">
              {data.boards.map((board) => (
                <ReportTable
                  key={board.name}
                  title={board.name}
                  columns={["Hạng", "Nhân vật", board.unit]}
                  rows={board.rows.map((row, index) => [
                    index + 1,
                    row.name,
                    reportNumber.format(row.score),
                  ])}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}
