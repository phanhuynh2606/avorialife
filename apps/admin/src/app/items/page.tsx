"use client";

import React, { useState } from "react";
import { AdminShell } from "../../components/AdminShell";
import { useAdminStore } from "../../lib/admin-store";
import { PageHeader, Tabs } from "../../components/ui";
import { ShoppingBag, Edit3, Save } from "lucide-react";

export default function ItemsShopPage() {
  const { shops, updateShopOfferPrice } = useAdminStore();
  const [activeShopKey, setActiveShopKey] = useState<keyof typeof shops>("seed");
  const [selectedOfferId, setSelectedOfferId] = useState<string>("seed_tomato");
  const [editingPrice, setEditingPrice] = useState<number | null>(null);

  const currentShop = shops[activeShopKey];
  const selectedOffer = currentShop.offers.find((o) => o.id === selectedOfferId) || currentShop.offers[0];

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

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                <thead>
                  <tr style={{ backgroundColor: "#F6F7F5", color: "#59615A", textAlign: "left", borderBottom: "1px solid #E3E6E1" }}>
                    <th style={{ padding: "10px 16px" }}>Vật phẩm</th>
                    <th style={{ padding: "10px 16px" }}>Phân loại</th>
                    <th style={{ padding: "10px 16px" }}>Cấp mở</th>
                    <th style={{ padding: "10px 16px" }}>Giá bán (Xu)</th>
                    <th style={{ padding: "10px 16px" }}>Trạng thái</th>
                    <th style={{ padding: "10px 16px", textAlign: "right" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {currentShop.offers.map((o) => {
                    const isSelected = o.id === selectedOffer?.id;
                    const isEditing = editingPrice !== null && isSelected;

                    return (
                      <tr
                        key={o.id}
                        onClick={() => setSelectedOfferId(o.id)}
                        style={{
                          borderBottom: "1px solid #EEF1EC",
                          backgroundColor: isSelected ? "#F0F6F2" : "#FFFFFF",
                          cursor: "pointer",
                        }}
                      >
                        <td style={{ padding: "12px 16px" }}>
                          <div style={{ fontWeight: 600, color: "#161A17" }}>{o.name}</div>
                          <div style={{ fontSize: "11px", fontFamily: "'JetBrains Mono', monospace", color: "#8A9A8F" }}>{o.id}</div>
                        </td>
                        <td style={{ padding: "12px 16px", color: "#59615A" }}>{o.category}</td>
                        <td style={{ padding: "12px 16px" }}>
                          <span style={{ fontSize: "12px", fontWeight: 600, color: "#1E6B47" }}>Lv {o.requiredLevel}</span>
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          {isEditing ? (
                            <div style={{ display: "flex", alignItems: "center", gap: "6px" }} onClick={(e) => e.stopPropagation()}>
                              <input
                                type="number"
                                value={editingPrice}
                                onChange={(e) => setEditingPrice(Number(e.target.value))}
                                style={{ width: "80px", height: "30px", border: "1px solid #1E6B47", borderRadius: "4px", padding: "0 6px", fontSize: "13px", fontWeight: 700 }}
                              />
                              <button
                                type="button"
                                onClick={() => handleSavePrice(o.id)}
                                style={{ padding: "4px 8px", backgroundColor: "#1E6B47", color: "#FFFFFF", border: "none", borderRadius: "4px", cursor: "pointer", fontSize: "11px" }}
                              >
                                Lưu
                              </button>
                            </div>
                          ) : (
                            <div style={{ fontWeight: 700, color: "#14502F" }}>
                              {o.priceXu.toLocaleString()} Xu
                              {o.priceRuby && <span style={{ color: "#0D6EFD", marginLeft: "6px" }}>/ {o.priceRuby} Lượng</span>}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "12px 16px" }}>
                          <span style={{ fontSize: "11px", fontWeight: 600, padding: "2px 8px", borderRadius: "999px", backgroundColor: "#E5F1EA", color: "#14502F" }}>
                            Đang bán
                          </span>
                        </td>
                        <td style={{ padding: "12px 16px", textAlign: "right" }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedOfferId(o.id);
                              setEditingPrice(o.priceXu);
                            }}
                            style={{
                              border: "1px solid #D3D8D1",
                              backgroundColor: "#FFFFFF",
                              borderRadius: "6px",
                              padding: "4px 8px",
                              fontSize: "12px",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                            }}
                          >
                            <Edit3 width={12} height={12} />
                            Đổi giá
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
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

              <button
                type="button"
                onClick={() => setEditingPrice(selectedOffer.priceXu)}
                style={{
                  height: "40px",
                  borderRadius: "8px",
                  backgroundColor: "#1E6B47",
                  color: "#FFFFFF",
                  border: "none",
                  fontSize: "13px",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  marginTop: "auto",
                }}
              >
                <Save width={14} height={14} />
                Lưu vào bản nháp SHOP_CONFIG
              </button>
            </section>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
