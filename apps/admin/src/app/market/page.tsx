"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ADMIN_OBSERVATIONS,
  type AdminMarketQuery,
  type AdminMarketReport,
} from "@avoria/contracts";
import { AdminShell } from "../../components/AdminShell";
import { CodeDetails } from "../../components/CodeDetails";
import { EmptyList } from "../../components/EmptyList";
import {
  reportNumber,
  reportTime,
  ReportTable,
} from "../../components/ReportTable";
import { PageHeader, StatCard, Tabs } from "../../components/ui";
import { useAdminReport } from "../../hooks/use-admin-report";

const views: { id: AdminMarketQuery["view"]; label: string }[] = [
  { id: "listings", label: "Đang bán" },
  { id: "trades", label: "Đã mua" },
  { id: "outliers", label: "Giá cần xem" },
];
const xu = (value: string) => reportNumber.format(BigInt(value));

function Item({ name, code }: { name: string | null; code: string }) {
  return (
    <div className="min-w-28 font-medium">
      {name ?? "Vật phẩm cũ"}
      <CodeDetails code={code} />
    </div>
  );
}

export default function MarketPage() {
  const [view, setView] = useState<AdminMarketQuery["view"]>("listings");
  const [page, setPage] = useState(1);
  const report = useAdminReport<AdminMarketReport>(
    `${ADMIN_OBSERVATIONS.MARKET}?view=${view}&page=${page}`,
  );
  const { data } = report;
  const result = data?.results;
  const pagination = result && { page, hasMore: result.hasMore, setPage };
  return (
    <AdminShell>
      <div className="space-y-5">
        <PageHeader
          title="Chợ Trời"
          description="Tin đang bán, giao dịch trong 7 ngày và giá chênh so với giá bán cho NPC lúc đăng tin."
        >
          <Link href="/analytics" className="text-sm text-primary underline">
            Phân tích dòng Xu
          </Link>
        </PageHeader>
        {data && (
          <div className="grid gap-4 sm:grid-cols-2">
            <StatCard
              title="Giá trị mua bán · 24 giờ"
              value={`${xu(data.xu24h)} Xu`}
            />
            <StatCard
              title="Giá trị mua bán · 7 ngày"
              value={`${xu(data.xu7d)} Xu`}
              subtext="Gồm Quầy Bác Ba, chưa tính phí giao dịch."
            />
          </div>
        )}
        <Tabs
          items={views}
          activeId={view}
          onChange={(id) => {
            setView(id);
            setPage(1);
          }}
        />
        {!result ? (
          <EmptyList {...report} />
        ) : result.view === "listings" ? (
          <ReportTable
            title="Tin đang bán"
            columns={[
              "Vật phẩm",
              "Người bán",
              "Còn lại",
              "Xu/món",
              "Hết hạn (VN)",
            ]}
            pagination={pagination}
            rows={result.rows.map((row) => [
              <Item
                key={row.itemCode}
                name={row.itemName}
                code={row.itemCode}
              />,
              row.seller,
              reportNumber.format(row.quantity),
              xu(row.unitPrice),
              reportTime.format(new Date(row.expiresAt)),
            ])}
          />
        ) : (
          <ReportTable
            title={
              result.view === "outliers"
                ? "Giao dịch cần xem giá"
                : "Giao dịch gần đây"
            }
            description={
              result.view === "outliers"
                ? "Giá ít nhất gấp đôi, tối đa bằng nửa giá NPC lúc đăng, hoặc được Chợ Trời gắn cờ."
                : undefined
            }
            columns={[
              "Vật phẩm",
              "Người mua",
              "Người bán",
              "Số món",
              "Xu/món",
              "Giá NPC/món",
              "Theo dõi",
              "Thời gian (VN)",
            ]}
            pagination={pagination}
            rows={result.rows.map((row) => [
              <Item
                key={row.itemCode}
                name={row.itemName}
                code={row.itemCode}
              />,
              row.buyer ?? "—",
              row.npc ? "Quầy Bác Ba" : (row.seller ?? "—"),
              reportNumber.format(row.quantity),
              xu(row.unitPrice),
              row.npcPrice ? xu(row.npcPrice) : "—",
              row.flagged ? "Có cờ theo dõi" : row.outlier ? "Chênh xa" : "—",
              reportTime.format(new Date(row.createdAt)),
            ])}
          />
        )}
      </div>
    </AdminShell>
  );
}
