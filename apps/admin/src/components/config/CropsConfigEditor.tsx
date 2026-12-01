"use client";

import { Edit3 } from "lucide-react";
import { useState } from "react";
import { useAdminStore } from "../../lib/admin-store";
import {
  Input,
  Label,
  SortableTableHead,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
  useTableSort,
} from "../ui";

export function CropsConfigEditor() {
  const { activeDomain, cropsConfig, updateCropItem } = useAdminStore();
  const [selectedCropCode, setSelectedCropCode] = useState("seed_wheat");

  const {
    sortKey: cropSortKey,
    sortDir: cropSortDir,
    toggleSort: toggleCropSort,
    sortRows: sortCropRows,
  } = useTableSort<
    | "name"
    | "code"
    | "unlockLevel"
    | "seedCostXu"
    | "growSeconds"
    | "harvestQuantity"
    | "sellXuPerUnit"
    | "xpReward"
  >();
  const sortedCrops = sortCropRows(Object.values(cropsConfig), {
    name: (c) => c.name,
    code: (c) => c.code,
    unlockLevel: (c) => c.unlockLevel,
    seedCostXu: (c) => c.seedCostXu,
    growSeconds: (c) => c.growSeconds,
    harvestQuantity: (c) => c.harvestQuantity,
    sellXuPerUnit: (c) => c.sellXuPerUnit,
    xpReward: (c) => c.xpReward,
  });

  if (activeDomain !== "crops") return null;
  // Cây trồng đang chọn để sửa
  const selectedCrop =
    cropsConfig[selectedCropCode] ||
    cropsConfig.seed_wheat ||
    Object.values(cropsConfig)[0]!;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "16px",
      }}
    >
      {/* Form chỉnh sửa nhanh cây trồng đang chọn */}
      <div
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #E3E6E1",
          borderRadius: "12px",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <Edit3 width={16} height={16} color="#1E6B47" />
            <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
              Chỉnh sửa thông số cây: {selectedCrop.name} ({selectedCrop.code})
            </h3>
          </div>
          <span style={{ fontSize: "12px", color: "#59615A" }}>
            Cấp mở khóa: Lv {selectedCrop.unlockLevel}
          </span>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
            gap: "12px",
          }}
        >
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Giá hạt mua (Xu)</Label>
            <Input
              type="number"
              value={selectedCrop.seedCostXu}
              onChange={(e) =>
                updateCropItem(selectedCrop.code, {
                  seedCostXu: parseInt(e.target.value) || 0,
                })
              }
              className="h-9 px-2 text-[13px]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Thời gian chín (giây)</Label>
            <Input
              type="number"
              value={selectedCrop.growSeconds}
              onChange={(e) =>
                updateCropItem(selectedCrop.code, {
                  growSeconds: parseInt(e.target.value) || 0,
                })
              }
              className="h-9 px-2 text-[13px]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Sản lượng thu</Label>
            <Input
              type="number"
              value={selectedCrop.harvestQuantity}
              onChange={(e) =>
                updateCropItem(selectedCrop.code, {
                  harvestQuantity: parseInt(e.target.value) || 0,
                })
              }
              className="h-9 px-2 text-[13px]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">Giá bán / đơn vị (Xu)</Label>
            <Input
              type="number"
              value={selectedCrop.sellXuPerUnit}
              onChange={(e) =>
                updateCropItem(selectedCrop.code, {
                  sellXuPerUnit: parseInt(e.target.value) || 0,
                })
              }
              className="h-9 px-2 text-[13px]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-xs">XP thu hoạch</Label>
            <Input
              type="number"
              value={selectedCrop.xpReward}
              onChange={(e) =>
                updateCropItem(selectedCrop.code, {
                  xpReward: parseInt(e.target.value) || 0,
                })
              }
              className="h-9 px-2 text-[13px]"
            />
          </div>
        </div>
      </div>

      {/* Bảng 15 loại cây */}
      <div
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid #E3E6E1",
          borderRadius: "12px",
          padding: "20px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "12px",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
            Danh mục 15 loại cây trồng (Click để sửa)
          </h3>
          <span style={{ fontSize: "12px", color: "#59615A" }}>
            Click dòng để chọn cây chỉnh sửa ở trên
          </span>
        </div>
        <div className="overflow-x-auto">
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                <SortableTableHead
                  sortKey="name"
                  activeKey={cropSortKey}
                  direction={cropSortDir}
                  onSort={() => toggleCropSort("name")}
                  className="px-3 h-10"
                >
                  Cây trồng
                </SortableTableHead>
                <SortableTableHead
                  sortKey="code"
                  activeKey={cropSortKey}
                  direction={cropSortDir}
                  onSort={() => toggleCropSort("code")}
                  className="px-3 h-10"
                >
                  Mã hạt
                </SortableTableHead>
                <SortableTableHead
                  sortKey="unlockLevel"
                  activeKey={cropSortKey}
                  direction={cropSortDir}
                  onSort={() => toggleCropSort("unlockLevel")}
                  className="px-3 h-10"
                >
                  Cấp mở
                </SortableTableHead>
                <SortableTableHead
                  sortKey="seedCostXu"
                  activeKey={cropSortKey}
                  direction={cropSortDir}
                  onSort={() => toggleCropSort("seedCostXu")}
                  align="right"
                  className="px-3 h-10"
                >
                  Giá hạt (Xu)
                </SortableTableHead>
                <SortableTableHead
                  sortKey="growSeconds"
                  activeKey={cropSortKey}
                  direction={cropSortDir}
                  onSort={() => toggleCropSort("growSeconds")}
                  align="right"
                  className="px-3 h-10"
                >
                  Thời gian chín
                </SortableTableHead>
                <SortableTableHead
                  sortKey="harvestQuantity"
                  activeKey={cropSortKey}
                  direction={cropSortDir}
                  onSort={() => toggleCropSort("harvestQuantity")}
                  align="right"
                  className="px-3 h-10"
                >
                  Sản lượng
                </SortableTableHead>
                <SortableTableHead
                  sortKey="sellXuPerUnit"
                  activeKey={cropSortKey}
                  direction={cropSortDir}
                  onSort={() => toggleCropSort("sellXuPerUnit")}
                  align="right"
                  className="px-3 h-10"
                >
                  Giá bán/đv
                </SortableTableHead>
                <SortableTableHead
                  sortKey="xpReward"
                  activeKey={cropSortKey}
                  direction={cropSortDir}
                  onSort={() => toggleCropSort("xpReward")}
                  align="right"
                  className="px-3 h-10"
                >
                  XP
                </SortableTableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedCrops.map((crop) => {
                const isSel = selectedCropCode === crop.code;
                return (
                  <TableRow
                    key={crop.code}
                    onClick={() => setSelectedCropCode(crop.code)}
                    className={
                      isSel
                        ? "bg-[#F0F6F2] hover:bg-[#F0F6F2] cursor-pointer"
                        : "cursor-pointer"
                    }
                  >
                    <TableCell
                      className={`px-3 py-2.5 font-semibold ${
                        isSel ? "text-[#1E6B47]" : ""
                      }`}
                    >
                      {crop.name} {isSel && "✏️"}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 font-mono text-[#59615A]">
                      {crop.code}
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      Lv {crop.unlockLevel}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-right">
                      {crop.seedCostXu} Xu
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-right">
                      {crop.growSeconds >= 3600
                        ? `${crop.growSeconds / 3600}h`
                        : `${crop.growSeconds / 60}p`}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-right">
                      {crop.harvestQuantity} đv
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-right text-[#1E6B47] font-semibold">
                      {crop.sellXuPerUnit} Xu
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-right font-bold text-[#14502F]">
                      +{crop.xpReward} XP
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
