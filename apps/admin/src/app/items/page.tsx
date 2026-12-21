"use client";

import { CodeDetails } from "../../components/CodeDetails";
import { useState } from "react";
import Link from "next/link";
import { Edit3, ShoppingBag } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  PageHeader,
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
  Tabs,
  useTableSort,
} from "../../components/ui";

interface Row {
  code: string;
  name: string;
  level: number | null;
  price: string;
  sort: number;
  note?: string;
}
type Cfg = Record<string, Record<string, unknown> | undefined>;
type Obj = Record<string, unknown>;

const xu = (n: unknown) => `${Number(n).toLocaleString("vi-VN")} Xu`;
const values = (v: unknown) => Object.values((v ?? {}) as Record<string, Obj>);

// Mỗi tab đọc giá từ đúng domain config Published; sửa giá đi qua trang Cấu hình để có validate + audit
const SHOPS: { id: string; label: string; domain: string; rows: (c: Cfg) => Row[] }[] = [
  {
    id: "seed",
    label: "Hạt giống",
    domain: "crops",
    rows: (c) =>
      values(c.crops).map((x) => ({
        code: String(x.code ?? x.key ?? x.name),
        name: String(x.name),
        level: Number(x.unlockLevel),
        price: xu(x.seedCostXu),
        sort: Number(x.seedCostXu),
        note: x.season ? `Mùa ${String(x.season)}` : undefined,
      })),
  },
  {
    id: "fertilizer",
    label: "Phân bón",
    domain: "care",
    rows: (c) =>
      values(c.care?.fertilizers).map((x) => ({
        code: String(x.code),
        name: String(x.name),
        level: Number(x.unlockLevel),
        price: xu(x.priceXu),
        sort: Number(x.priceXu),
        note: `Rút ${Math.round(Number(x.reduction) * 100)}% thời gian`,
      })),
  },
  {
    id: "livestock",
    label: "Vật nuôi & cám",
    domain: "livestock",
    rows: (c) =>
      Object.entries((c.livestock ?? {}) as Record<string, Obj>).flatMap(([key, x]) => {
        const feed = x.feed as Obj | undefined;
        return [
          { code: key, name: String(x.name), level: Number(x.unlockLevel), price: xu(x.animalCostXu), sort: Number(x.animalCostXu) },
          ...(feed
            ? [{
                code: String(feed.code),
                name: String(feed.name),
                level: Number(x.unlockLevel),
                price: xu(feed.bagPriceXu),
                sort: Number(feed.bagPriceXu),
                note: `${String(feed.portionsPerBag)} phần/bao`,
              }]
            : []),
        ];
      }),
  },
  {
    id: "meals",
    label: "Tiệm ăn",
    domain: "shop",
    rows: (c) =>
      values(c.shop?.meals).map((x) => ({
        code: String(x.code),
        name: String(x.name),
        level: null,
        price: xu(x.priceXu),
        sort: Number(x.priceXu),
        note: `+${String(x.energy)} thể lực`,
      })),
  },
  {
    id: "offers",
    label: "Suất bán thêm",
    domain: "shop",
    rows: (c) =>
      values(c.shop?.offers).map((x) => ({
        code: String(x.id),
        name: String(x.name),
        level: Number(x.unlockLevel ?? 1),
        price: x.currency === "GEMS" ? `${String(x.price)} Lượng` : xu(x.price),
        sort: Number(x.price),
        note: x.isActive === false ? "Đang tắt" : x.perPlayerLimit ? `Tối đa ${String(x.perPlayerLimit)}/người` : undefined,
      })),
  },
  {
    id: "vehicles",
    label: "Xe",
    domain: "vehicles",
    rows: (c) =>
      Object.entries((c.vehicles ?? {}) as Record<string, Obj>).map(([key, x]) => ({
        code: key,
        name: String(x.name),
        level: Number(x.unlockLevel),
        price: x.priceGems ? `${xu(x.priceXu)} · ${String(x.priceGems)} Lượng` : xu(x.priceXu),
        sort: Number(x.priceXu),
      })),
  },
];

export default function ItemsShopPage() {
  const { rawConfig, configError, configLoaded } = useAdminStore();
  const [tab, setTab] = useState(SHOPS[0]!.id);
  const shop = SHOPS.find((s) => s.id === tab)!;
  const { sortKey, sortDir, toggleSort, sortRows } = useTableSort<"name" | "level" | "price">();
  const rows = sortRows(shop.rows(rawConfig as Cfg), {
    name: (r) => r.name,
    level: (r) => r.level ?? 0,
    price: (r) => r.sort,
  });

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Vật phẩm & Cửa hàng"
          description="Bảng giá đang áp dụng. Mở cấu hình để sửa giá và kiểm tra trước khi phát hành."
        >
          <Tabs
            items={SHOPS.map(({ id, label }) => ({ id, label }))}
            activeId={tab}
            onChange={setTab}
          />
        </PageHeader>

        <Card className="overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border py-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-primary" />
                {shop.label} ({rows.length})
              </CardTitle>
              <CodeDetails code={shop.domain} title="Mã phân hệ" />
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href={`/config?domain=${shop.domain}`}>
                <Edit3 className="h-3.5 w-3.5" />
                Sửa giá ở Cấu hình
              </Link>
            </Button>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <SortableTableHead
                  sortKey="name"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={() => toggleSort("name")}
                >
                  Tên
                </SortableTableHead>
                <SortableTableHead
                  sortKey="level"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={() => toggleSort("level")}
                >
                  Cấp mở
                </SortableTableHead>
                <SortableTableHead
                  sortKey="price"
                  activeKey={sortKey}
                  direction={sortDir}
                  onSort={() => toggleSort("price")}
                  align="right"
                >
                  Giá
                </SortableTableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={3}
                    className="text-center text-sm text-muted-foreground"
                  >
                    {configError
                      ? "Lỗi tải cấu hình. " + configError
                      : configLoaded
                        ? "Chưa có dữ liệu."
                        : "Đang tải…"}
                  </TableCell>
                </TableRow>
              )}
              {rows.map((r) => (
                <TableRow key={r.code}>
                  <TableCell>
                    <div className="font-semibold text-foreground">
                      {r.name}
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">
                      <CodeDetails code={r.code} />
                      {r.note && ` · ${r.note}`}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">
                    {r.level ?? "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold tabular-nums">
                    {r.price}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>
    </AdminShell>
  );
}
