"use client";

import React, { useState } from "react";
import { Edit3, Save, ShoppingBag } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  PageHeader,
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  useTableSort,
} from "../../components/ui";
import { cn } from "../../lib/utils";

export default function ItemsShopPage() {
  const { shops, updateShopOfferPrice } = useAdminStore();
  const [activeShopKey, setActiveShopKey] =
    useState<keyof typeof shops>("seed");
  const [selectedOfferId, setSelectedOfferId] = useState<string>("seed_tomato");
  const [editingPrice, setEditingPrice] = useState<number | null>(null);

  const currentShop = shops[activeShopKey];
  const selectedOffer =
    currentShop.offers.find((o) => o.id === selectedOfferId) ||
    currentShop.offers[0];

  const { sortKey, sortDir, toggleSort, sortRows } = useTableSort<
    "name" | "category" | "level" | "price"
  >();
  const sortedOffers = sortRows(currentShop.offers, {
    name: (o) => o.name,
    category: (o) => o.category,
    level: (o) => o.requiredLevel,
    price: (o) => o.priceXu,
  });

  const handleSavePrice = (offerId: string) => {
    if (editingPrice === null || editingPrice < 0) return;
    updateShopOfferPrice(activeShopKey, offerId, editingPrice);
    setEditingPrice(null);
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Vật phẩm & Cửa hàng"
          description="Cấu hình niêm yết giá bán Xu/Lượng (gems), cấp độ mở khóa và điều kiện mua bán tại các NPC Shop."
        >
          <Tabs
            items={[
              { id: "seed", label: "Hạt giống" },
              { id: "feed", label: "Vật tư & Thức ăn" },
              { id: "general", label: "Tiệm tạp hóa" },
              { id: "fashion", label: "Thời trang" },
            ]}
            activeId={activeShopKey}
            onChange={(id) => {
              setActiveShopKey(id as keyof typeof shops);
              setEditingPrice(null);
            }}
          />
        </PageHeader>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Bảng vật phẩm */}
          <Card className="lg:col-span-8 overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border py-4">
              <div>
                <CardTitle>{currentShop.name}</CardTitle>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Bản nháp SHOP_CONFIG đang chỉnh sửa
                </p>
              </div>
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {currentShop.offers.length} mặt hàng
              </span>
            </CardHeader>

            <Table className="text-[13px]">
              <TableHeader>
                <TableRow>
                  <SortableTableHead
                    sortKey="name"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={() => toggleSort("name")}
                  >
                    Vật phẩm
                  </SortableTableHead>
                  <SortableTableHead
                    sortKey="category"
                    activeKey={sortKey}
                    direction={sortDir}
                    onSort={() => toggleSort("category")}
                  >
                    Phân loại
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
                  >
                    Giá bán (Xu)
                  </SortableTableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead className="text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedOffers.map((o) => {
                  const isSelected = o.id === selectedOffer?.id;
                  const isEditing = editingPrice !== null && isSelected;

                  return (
                    <TableRow
                      key={o.id}
                      onClick={() => setSelectedOfferId(o.id)}
                      className={cn(
                        "cursor-pointer",
                        isSelected && "bg-primary/10 hover:bg-primary/15",
                      )}
                    >
                      <TableCell>
                        <div className="font-semibold text-foreground">
                          {o.name}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {o.id}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {o.category}
                      </TableCell>
                      <TableCell>
                        <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                          Lv {o.requiredLevel}
                        </span>
                      </TableCell>
                      <TableCell>
                        {isEditing ? (
                          <div
                            className="flex items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Input
                              type="number"
                              value={editingPrice}
                              onChange={(e) =>
                                setEditingPrice(Number(e.target.value))
                              }
                              className="w-24 h-8 font-mono text-xs font-bold tabular-nums"
                            />
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleSavePrice(o.id)}
                              className="h-8 px-2.5 text-xs"
                            >
                              Lưu
                            </Button>
                          </div>
                        ) : (
                          <div className="font-mono font-semibold tabular-nums text-foreground">
                            {o.priceXu.toLocaleString()} Xu
                            {o.priceRuby && (
                              <span className="ml-1.5 text-sky-600 dark:text-sky-400">
                                / {o.priceRuby} Lượng
                              </span>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Đang bán
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedOfferId(o.id);
                            setEditingPrice(o.priceXu);
                          }}
                        >
                          <Edit3 className="h-3 w-3" />
                          Đổi giá
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>

          {/* Chi tiết mặt hàng */}
          {selectedOffer && (
            <Card className="lg:col-span-4">
              <CardContent className="p-5 space-y-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/12 text-primary">
                    <ShoppingBag className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-foreground truncate">
                      {selectedOffer.name}
                    </h3>
                    <div className="font-mono text-xs text-muted-foreground truncate">
                      {selectedOffer.id}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-border/80 bg-muted/35 p-4 space-y-2.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">
                      Cửa hàng niêm yết
                    </span>
                    <span className="font-semibold text-foreground text-right">
                      {currentShop.name}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">
                      Giá niêm yết hiện tại
                    </span>
                    <span className="font-mono font-bold text-primary tabular-nums">
                      {selectedOffer.priceXu.toLocaleString()} Xu
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">
                      Yêu cầu cấp độ
                    </span>
                    <span className="font-semibold text-foreground">
                      Cấp {selectedOffer.requiredLevel}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Tồn kho</span>
                    <span className="font-semibold text-foreground">
                      Vô hạn (NPC Shop)
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Ghi chú cân bằng kinh tế
                  </div>
                  <div className="rounded-lg border border-border/70 bg-muted/25 p-3 text-xs leading-relaxed text-foreground/90">
                    {selectedOffer.note}
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => setEditingPrice(selectedOffer.priceXu)}
                  className="w-full"
                >
                  <Save className="h-3.5 w-3.5" />
                  Sửa giá trong bản nháp SHOP_CONFIG
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
