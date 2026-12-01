"use client";

import { useState } from "react";
import type { LivestockConfigItem } from "../../lib/admin-mock-data";
import { useAdminStore } from "../../lib/admin-store";
import {
  Button,
  Input,
  Label,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui";

interface LivestockConfigEditorProps {
  animal: LivestockConfigItem;
  selectedAnimal: string;
  setSelectedAnimal: (type: string) => void;
}

export function LivestockConfigEditor({
  animal,
  selectedAnimal,
  setSelectedAnimal,
}: LivestockConfigEditorProps) {
  const { activeDomain, livestockMap, updateLivestockItem } = useAdminStore();
  const [activeLivestockTab, setActiveLivestockTab] = useState<
    "animals" | "barns" | "feed"
  >("animals");
  if (activeDomain !== "livestock") return null;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "16px",
      }}
    >
      {/* Livestock Sub-tabs */}
      <div
        style={{
          display: "flex",
          gap: "8px",
          borderBottom: "1px solid #E3E6E1",
          paddingBottom: "8px",
        }}
      >
        {[
          { id: "animals", label: "5 Loài vật nuôi" },
          { id: "barns", label: "Bậc chuồng trại (Tiers)" },
          { id: "feed", label: "Thức ăn & Máng ăn (Feed)" },
        ].map((t) => (
          <Button
            key={t.id}
            type="button"
            variant={activeLivestockTab === t.id ? "default" : "ghost"}
            size="sm"
            onClick={() => setActiveLivestockTab(t.id as any)}
            className={
              activeLivestockTab === t.id
                ? "h-9 px-3.5 text-[13px] font-semibold"
                : "h-9 px-3.5 text-[13px] font-semibold bg-[#F6F7F5] text-[#59615A]"
            }
          >
            {t.label}
          </Button>
        ))}
      </div>

      {activeLivestockTab === "animals" && (
        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
          {/* Danh sách 5 loài */}
          <div
            style={{
              flex: "1 1 200px",
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "12px 16px",
                borderBottom: "1px solid #E3E6E1",
                fontWeight: 700,
                fontSize: "13px",
              }}
            >
              Danh mục loài vật
            </div>
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {Object.values(livestockMap).map((a) => {
                const isSel = selectedAnimal === a.type;
                return (
                  <li
                    key={a.type}
                    onClick={() => setSelectedAnimal(a.type)}
                    style={{
                      padding: "12px 16px",
                      borderBottom: "1px solid #EEF1EC",
                      backgroundColor: isSel ? "#F0F6F2" : "#FFFFFF",
                      borderLeft: isSel
                        ? "3px solid #1E6B47"
                        : "3px solid transparent",
                      cursor: "pointer",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <span style={{ fontWeight: 600, fontSize: "14px" }}>
                        {a.name}
                      </span>
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: 700,
                          padding: "2px 6px",
                          borderRadius: "4px",
                          backgroundColor:
                            a.kind === "PRODUCE" ? "#E5F1EA" : "#FDF1E2",
                          color: a.kind === "PRODUCE" ? "#14502F" : "#8A4200",
                        }}
                      >
                        {a.kind}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: "12px",
                        color: "#59615A",
                        marginTop: "2px",
                      }}
                    >
                      Cấp {a.unlockLevel} · {a.animalCostXu} Xu
                      {a.barn ? ` (ở chuồng ${a.barn})` : ""}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Parameter Editor cho loài đang chọn */}
          <div
            style={{
              flex: "2 1 360px",
              backgroundColor: "#FFFFFF",
              border: "1px solid #E3E6E1",
              borderRadius: "12px",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
              }}
            >
              <div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: "18px",
                    fontWeight: 700,
                  }}
                >
                  {animal.name} ({animal.type})
                </h3>
                <span style={{ fontSize: "12px", color: "#59615A" }}>
                  {animal.barn
                    ? `Sống chung chuồng ${animal.barn} (ADR-032)`
                    : `Chủ chuồng ${animal.type}`}{" "}
                  · Cấp mở khóa: Lv {animal.unlockLevel}
                </span>
              </div>
              <span
                style={{
                  fontSize: "12px",
                  padding: "4px 8px",
                  borderRadius: "6px",
                  backgroundColor: "#F6F7F5",
                  color: "#3F4741",
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                {animal.kind === "PRODUCE"
                  ? "Đẻ trứng / Cho sữa lặp lại"
                  : "Nuôi 1 lứa / Xuất chuồng"}
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "12px",
              }}
            >
              <div className="flex flex-col gap-1">
                <Label className="text-xs">Giá con giống (Xu)</Label>
                <Input
                  type="number"
                  value={animal.animalCostXu}
                  onChange={(e) =>
                    updateLivestockItem(animal.type, {
                      animalCostXu: parseInt(e.target.value) || 0,
                    })
                  }
                  className="h-9 text-[13px]"
                />
                <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                  {animal.type === "COW"
                    ? "200 Xu (chuồng cấp 1 là 1.500 Xu)"
                    : "Giá mua tại tiệm"}
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs">Chu kỳ sinh trưởng (phút)</Label>
                <Input
                  type="number"
                  value={animal.cycleMinutes}
                  onChange={(e) =>
                    updateLivestockItem(animal.type, {
                      cycleMinutes: parseInt(e.target.value) || 0,
                    })
                  }
                  className="h-9 text-[13px]"
                />
                <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                  Thời gian chờ thu hoạch
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs">Thức ăn tiêu hao / chu kỳ</Label>
                <Input
                  type="number"
                  value={animal.feedPerCycle}
                  onChange={(e) =>
                    updateLivestockItem(animal.type, {
                      feedPerCycle: parseInt(e.target.value) || 0,
                    })
                  }
                  className="h-9 text-[13px]"
                />
                <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                  Phần cám / cỏ tiêu thụ
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-xs">XP nhận được / chu kỳ</Label>
                <Input
                  type="number"
                  value={animal.xpPerCycle}
                  onChange={(e) =>
                    updateLivestockItem(animal.type, {
                      xpPerCycle: parseInt(e.target.value) || 0,
                    })
                  }
                  className="h-9 text-[13px]"
                />
                <span style={{ fontSize: "11px", color: "#8A9A8F" }}>
                  Kinh nghiệm khi chăm/thu
                </span>
              </div>
            </div>

            {/* Thông tin sản phẩm hoặc xẻ thịt */}
            <div
              style={{
                backgroundColor: "#F6F7F5",
                padding: "12px",
                borderRadius: "8px",
                fontSize: "13px",
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: "4px" }}>
                {animal.kind === "PRODUCE"
                  ? "Sản phẩm thu được:"
                  : "Xuất chuồng & Xẻ thịt:"}
              </div>
              {animal.product && (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                  }}
                >
                  <span>
                    {animal.product.name} ({animal.product.code})
                  </span>
                  <b>
                    {animal.product.quantity} cái · Bán {animal.product.sellXu}{" "}
                    Xu/đv
                  </b>
                </div>
              )}
              {animal.meat && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  <div>
                    Bán nguyên con: <b>{animal.meat.wholeXu} Xu</b>
                  </div>
                  <div>
                    Xẻ thịt ({animal.meat.cut.name}):{" "}
                    <b>
                      {animal.meat.cut.quantity} miếng ·{" "}
                      {animal.meat.cut.sellXu} Xu/miếng
                    </b>{" "}
                    (Tổng: {animal.meat.cut.quantity * animal.meat.cut.sellXu}{" "}
                    Xu)
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab: Bậc chuồng trại */}
      {activeLivestockTab === "barns" && (
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid #E3E6E1",
            borderRadius: "12px",
            padding: "20px",
          }}
        >
          <h3
            style={{
              margin: "0 0 12px",
              fontSize: "16px",
              fontWeight: 700,
            }}
          >
            Bậc chuồng trại theo loài chủ chuồng (ADR-026)
          </h3>
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                <TableHead className="px-3 h-10">Chuồng</TableHead>
                <TableHead className="px-3 h-10">Bậc 1 (Mở khóa)</TableHead>
                <TableHead className="px-3 h-10">Bậc 2 (Nâng cấp)</TableHead>
                <TableHead className="px-3 h-10">Bậc 3 (Nâng cấp)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="p-3 font-semibold">
                  Chuồng Gà / Vịt (CHICKEN)
                </TableCell>
                <TableCell className="p-3">
                  Lv 7 · 4 con · <b>300 Xu</b>
                </TableCell>
                <TableCell className="p-3">
                  Lv 10 · 6 con · <b>800 Xu</b>
                </TableCell>
                <TableCell className="p-3">
                  Lv 16 · 8 con · <b>1.500 Xu</b>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="p-3 font-semibold">
                  Chuồng Bò Sữa (COW)
                </TableCell>
                <TableCell className="p-3">
                  Lv 12 · 4 con · <b>1.500 Xu</b>
                </TableCell>
                <TableCell className="p-3">
                  Lv 14 · 6 con · <b>2.500 Xu</b>
                </TableCell>
                <TableCell className="p-3">
                  Lv 18 · 8 con · <b>4.000 Xu</b>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="p-3 font-semibold">
                  Chuồng Heo (PIG)
                </TableCell>
                <TableCell className="p-3">
                  Lv 14 · 4 con · <b>1.200 Xu</b>
                </TableCell>
                <TableCell className="p-3">
                  Lv 16 · 6 con · <b>2.000 Xu</b>
                </TableCell>
                <TableCell className="p-3">
                  Lv 20 · 8 con · <b>3.500 Xu</b>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="p-3 font-semibold">
                  Ao Cá Đồng (FISH)
                </TableCell>
                <TableCell className="p-3">
                  Lv 17 · 4 con · <b>2.500 Xu</b>
                </TableCell>
                <TableCell className="p-3">
                  Lv 18 · 6 con · <b>4.000 Xu</b>
                </TableCell>
                <TableCell className="p-3">
                  Lv 20 · 8 con · <b>6.500 Xu</b>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}

      {/* Tab: Thức ăn & Máng ăn */}
      {activeLivestockTab === "feed" && (
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid #E3E6E1",
            borderRadius: "12px",
            padding: "20px",
          }}
        >
          <h3
            style={{
              margin: "0 0 12px",
              fontSize: "16px",
              fontWeight: 700,
            }}
          >
            Thức ăn gia súc & Công thức tự làm
          </h3>
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                <TableHead className="px-3 h-10">Thức ăn</TableHead>
                <TableHead className="px-3 h-10">Mã Item</TableHead>
                <TableHead className="px-3 h-10">
                  Bao mua Shop (10 phần)
                </TableHead>
                <TableHead className="px-3 h-10">
                  Công thức tự làm (1 phần)
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="p-3 font-semibold">
                  Cám Gà / Vịt
                </TableCell>
                <TableCell className="p-3 font-mono">feed_chicken</TableCell>
                <TableCell className="p-3">50 Xu</TableCell>
                <TableCell className="p-3">1 Lúa Mì (crop_wheat)</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="p-3 font-semibold">
                  Cỏ Khô (Bò Sữa)
                </TableCell>
                <TableCell className="p-3 font-mono">feed_cow</TableCell>
                <TableCell className="p-3">150 Xu</TableCell>
                <TableCell className="p-3">1 Lúa Mì + 1 Bắp Ngô</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="p-3 font-semibold">Cám Heo</TableCell>
                <TableCell className="p-3 font-mono">feed_pig</TableCell>
                <TableCell className="p-3">200 Xu</TableCell>
                <TableCell className="p-3">1 Bắp Ngô + 1 Cà Rốt</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="p-3 font-semibold">Thính Cá</TableCell>
                <TableCell className="p-3 font-mono">feed_fish</TableCell>
                <TableCell className="p-3">100 Xu</TableCell>
                <TableCell className="p-3">1 Bắp Ngô</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
