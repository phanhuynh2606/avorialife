"use client";

import { CodeDetails } from "../../components/CodeDetails";
import { FIELD_HINTS, FIELD_SECTIONS } from "../../constants/config-meta";
import { Edit3 } from "lucide-react";
import { useState } from "react";
import { useAdminStore } from "../../lib/admin-store";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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
import { cn } from "../../lib/utils";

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
  const selectedCrop =
    cropsConfig[selectedCropCode] ||
    cropsConfig.seed_wheat ||
    Object.values(cropsConfig)[0]!;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Edit3 className="h-4 w-4 text-primary" />
            Thông số cây {selectedCrop.name}
          </CardTitle>
          <span className="font-mono text-xs text-muted-foreground">
            Cấp mở khóa: Lv {selectedCrop.unlockLevel}
          </span>
        </CardHeader>

        <p className="px-5 pb-3 text-xs text-muted-foreground">
          {FIELD_SECTIONS.crops[0]?.desc}
        </p>
        <CardContent className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Giá hạt mua (Xu)</Label>
            <p className="text-[11px] text-muted-foreground">
              {FIELD_HINTS.seedCostXu}
            </p>
            <Input
              type="number"
              value={selectedCrop.seedCostXu}
              onChange={(e) =>
                updateCropItem(selectedCrop.code, {
                  seedCostXu: parseInt(e.target.value, 10) || 0,
                })
              }
              className="font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Thời gian chín (giây)</Label>
            <p className="text-[11px] text-muted-foreground">
              {FIELD_HINTS.growSeconds}
            </p>
            <Input
              type="number"
              value={selectedCrop.growSeconds}
              onChange={(e) =>
                updateCropItem(selectedCrop.code, {
                  growSeconds: parseInt(e.target.value, 10) || 0,
                })
              }
              className="font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Sản lượng thu</Label>
            <p className="text-[11px] text-muted-foreground">
              {FIELD_HINTS.harvestQuantity}
            </p>
            <Input
              type="number"
              value={selectedCrop.harvestQuantity}
              onChange={(e) =>
                updateCropItem(selectedCrop.code, {
                  harvestQuantity: parseInt(e.target.value, 10) || 0,
                })
              }
              className="font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Giá bán / đơn vị (Xu)</Label>
            <p className="text-[11px] text-muted-foreground">
              {FIELD_HINTS.sellXuPerUnit}
            </p>
            <Input
              type="number"
              value={selectedCrop.sellXuPerUnit}
              onChange={(e) =>
                updateCropItem(selectedCrop.code, {
                  sellXuPerUnit: parseInt(e.target.value, 10) || 0,
                })
              }
              className="font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">XP thu hoạch</Label>
            <p className="text-[11px] text-muted-foreground">
              {FIELD_HINTS.xpReward}
            </p>
            <Input
              type="number"
              value={selectedCrop.xpReward}
              onChange={(e) =>
                updateCropItem(selectedCrop.code, {
                  xpReward: parseInt(e.target.value, 10) || 0,
                })
              }
              className="font-mono tabular-nums"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border py-4">
          <CardTitle>Danh mục cây trồng</CardTitle>
          <span className="text-xs text-muted-foreground">
            Click dòng để chỉnh sửa ở trên
          </span>
        </CardHeader>
        <Table className="table-fixed text-[13px] [overflow-wrap:anywhere] [&_td]:px-2 [&_th]:px-2 [&_th_svg]:shrink-0">
          <TableHeader>
            <TableRow>
              <SortableTableHead
                sortKey="name"
                activeKey={cropSortKey}
                direction={cropSortDir}
                onSort={() => toggleCropSort("name")}
              >
                Cây trồng
              </SortableTableHead>
              <SortableTableHead
                sortKey="code"
                activeKey={cropSortKey}
                direction={cropSortDir}
                onSort={() => toggleCropSort("code")}
              >
                Mã hạt
              </SortableTableHead>
              <SortableTableHead
                sortKey="unlockLevel"
                activeKey={cropSortKey}
                direction={cropSortDir}
                onSort={() => toggleCropSort("unlockLevel")}
              >
                Cấp mở
              </SortableTableHead>
              <SortableTableHead
                sortKey="seedCostXu"
                activeKey={cropSortKey}
                direction={cropSortDir}
                onSort={() => toggleCropSort("seedCostXu")}
                align="right"
              >
                Giá hạt (Xu)
              </SortableTableHead>
              <SortableTableHead
                sortKey="growSeconds"
                activeKey={cropSortKey}
                direction={cropSortDir}
                onSort={() => toggleCropSort("growSeconds")}
                align="right"
              >
                Thời gian chín
              </SortableTableHead>
              <SortableTableHead
                sortKey="harvestQuantity"
                activeKey={cropSortKey}
                direction={cropSortDir}
                onSort={() => toggleCropSort("harvestQuantity")}
                align="right"
              >
                Sản lượng
              </SortableTableHead>
              <SortableTableHead
                sortKey="sellXuPerUnit"
                activeKey={cropSortKey}
                direction={cropSortDir}
                onSort={() => toggleCropSort("sellXuPerUnit")}
                align="right"
              >
                Giá bán/đv
              </SortableTableHead>
              <SortableTableHead
                sortKey="xpReward"
                activeKey={cropSortKey}
                direction={cropSortDir}
                onSort={() => toggleCropSort("xpReward")}
                align="right"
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
                  className={cn(
                    "cursor-pointer",
                    isSel && "bg-primary/10 hover:bg-primary/15",
                  )}
                >
                  <TableCell
                    className={cn(
                      "font-semibold",
                      isSel ? "text-primary" : "text-foreground",
                    )}
                  >
                    {crop.name}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    <CodeDetails code={crop.code} />
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">
                    Lv {crop.unlockLevel}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {crop.seedCostXu} Xu
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {crop.growSeconds >= 3600
                      ? `${crop.growSeconds / 3600}h`
                      : `${crop.growSeconds / 60}p`}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {crop.harvestQuantity} đv
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold text-primary tabular-nums">
                    {crop.sellXuPerUnit} Xu
                  </TableCell>
                  <TableCell className="text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    +{crop.xpReward} XP
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
