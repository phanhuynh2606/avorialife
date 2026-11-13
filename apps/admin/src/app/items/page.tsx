"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import {
  Button,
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
import { ShoppingBag, Edit3, Save } from "lucide-react";

export default function ItemsShopPage() {
  const { shops, updateShopOfferPrice } = useAdminStore();
  const [activeShopKey, setActiveShopKey] = useState<keyof typeof shops>("seed");
  const [selectedOfferId, setSelectedOfferId] = useState<string>("seed_tomato");
  const [editingPrice, setEditingPrice] = useState<number | null>(null);

  const currentShop = shops[activeShopKey];
  const selectedOffer = currentShop.offers.find((o) => o.id === selectedOfferId) || currentShop.offers[0];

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
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Header & Tabs */}
        <PageHeader
          title="Vật phẩm & Cửa hàng (Shop & Catalog)"
          description="Cấu hình niêm yết giá bán Xu/Lượng (gems), cấp độ mở khóa và điều kiện mua bán tại các NPC Shop."
        >
          <Tabs
            items={[
              { id: "seed", label: "Cửa hàng hạt giống" },
              { id: "feed", label: "Vật tư & Thức ăn" },
              { id: "general", label: "Tiệm tạp hóa" },
              { id: "fashion", label: "Shop thời trang" },
            ]}
            activeId={activeShopKey}
            onChange={(id) => {
              setActiveShopKey(id as any);
              setEditingPrice(null);
            }}
          />
        </PageHeader>

        {/* 2-Column Layout */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "20px", alignItems: "flex-start" }}>
          {/* Left: Offers Table */}
          <section
            style={{
              flex: "2 1 600px",
              minWidth: 0,
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              overflow: "hidden",
            }}
          >
            <div style={{ padding: "16px 20px", borderBottom: "1px solid #E3E6E1", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "15px", fontWeight: 600 }}>{currentShop.name}</h2>
                <div style={{ fontSize: "12px", color: "#59615A", marginTop: "2px" }}>Bản nháp SHOP_CONFIG đang chỉnh sửa</div>
              </div>
              <span style={{ fontSize: "12px", backgroundColor: "#E5F1EA", color: "#14502F", padding: "3px 8px", borderRadius: "4px", fontWeight: 600 }}>
                {currentShop.offers.length} mặt hàng
              </span>
            </div>

            <div className="overflow-x-auto">
              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                    <SortableTableHead sortKey="name" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("name")} className="px-4 h-10">Vật phẩm</SortableTableHead>
                    <SortableTableHead sortKey="category" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("category")} className="px-4 h-10">Phân loại</SortableTableHead>
                    <SortableTableHead sortKey="level" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("level")} className="px-4 h-10">Cấp mở</SortableTableHead>
                    <SortableTableHead sortKey="price" activeKey={sortKey} direction={sortDir} onSort={() => toggleSort("price")} className="px-4 h-10">Giá bán (Xu)</SortableTableHead>
                    <TableHead className="px-4 h-10">Trạng thái</TableHead>
                    <TableHead className="px-4 h-10 text-right">Thao tác</TableHead>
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
                        className={isSelected ? "bg-[#F0F6F2] hover:bg-[#F0F6F2] cursor-pointer" : "cursor-pointer"}
                      >
                        <TableCell className="px-4 py-3">
                          <div style={{ fontWeight: 600, color: "#161A17" }}>{o.name}</div>
                          <div style={{ fontSize: "11px", fontFamily: "'JetBrains Mono', monospace", color: "#8A9A8F" }}>{o.id}</div>
                        </TableCell>
                        <TableCell className="px-4 py-3 text-[#59615A]">{o.category}</TableCell>
                        <TableCell className="px-4 py-3">
                          <span style={{ fontSize: "12px", fontWeight: 600, color: "#1E6B47" }}>Lv {o.requiredLevel}</span>
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          {isEditing ? (
                            <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                              <Input
                                type="number"
                                value={editingPrice}
                                onChange={(e) => setEditingPrice(Number(e.target.value))}
                                className="w-20 h-[30px] border-[#1E6B47] px-1.5 text-[13px] font-bold"
                              />
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => handleSavePrice(o.id)}
                                className="h-[30px] px-2 text-[11px]"
                              >
                                Lưu
                              </Button>
                            </div>
                          ) : (
                            <div style={{ fontWeight: 700, color: "#14502F" }}>
                              {o.priceXu.toLocaleString()} Xu
                              {o.priceRuby && <span style={{ color: "#0D6EFD", marginLeft: "6px" }}>/ {o.priceRuby} Lượng</span>}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          <span style={{ fontSize: "11px", fontWeight: 600, padding: "2px 8px", borderRadius: "999px", backgroundColor: "#E5F1EA", color: "#14502F" }}>
                            Đang bán
                          </span>
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs gap-1"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedOfferId(o.id);
                              setEditingPrice(o.priceXu);
                            }}
                          >
                            <Edit3 className="w-3 h-3" />
                            Đổi giá
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </section>

          {/* Right: Item Detail Panel */}
          {selectedOffer && (
            <section
              style={{
                flex: "1 1 320px",
                minWidth: 0,
                backgroundColor: "#FFFFFF",
                border: "1px solid #E3E6E1",
                borderRadius: "12px",
                padding: "24px",
                display: "flex",
                flexDirection: "column",
                gap: "18px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ width: "48px", height: "48px", borderRadius: "10px", backgroundColor: "#E5F1EA", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "22px" }}>
                  <ShoppingBag width={24} height={24} color="#14502F" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "17px", fontWeight: 700 }}>{selectedOffer.name}</h3>
                  <div style={{ fontSize: "12px", fontFamily: "'JetBrains Mono', monospace", color: "#59615A" }}>{selectedOffer.id}</div>
                </div>
              </div>

              <div style={{ backgroundColor: "#F6F7F5", borderRadius: "8px", padding: "14px", display: "flex", flexDirection: "column", gap: "10px", fontSize: "13px" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#59615A" }}>Cửa hàng niêm yết:</span>
                  <span style={{ fontWeight: 600 }}>{currentShop.name}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#59615A" }}>Giá niêm yết hiện tại:</span>
                  <span style={{ fontWeight: 700, color: "#14502F" }}>{selectedOffer.priceXu.toLocaleString()} Xu</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#59615A" }}>Yêu cầu cấp độ:</span>
                  <span style={{ fontWeight: 600 }}>Cấp {selectedOffer.requiredLevel}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#59615A" }}>Tồn kho:</span>
                  <span style={{ fontWeight: 600 }}>Vô hạn (NPC Shop)</span>
                </div>
              </div>

              <div>
                <div style={{ fontSize: "12px", fontWeight: 600, color: "#59615A", textTransform: "uppercase", marginBottom: "6px" }}>
                  Ghi chú cân bằng kinh tế:
                </div>
                <div style={{ fontSize: "13px", color: "#161A17", lineHeight: "1.5", backgroundColor: "#FAFAF9", padding: "12px", borderRadius: "6px", border: "1px solid #EEF1EC" }}>
                  {selectedOffer.note}
                </div>
              </div>

              <Button
                type="button"
                onClick={() => setEditingPrice(selectedOffer.priceXu)}
                className="mt-auto"
              >
                <Save className="w-3.5 h-3.5" />
                Lưu vào bản nháp SHOP_CONFIG
              </Button>
            </section>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
