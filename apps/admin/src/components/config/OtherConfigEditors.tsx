"use client";

import { useAdminStore } from "../../lib/admin-store";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui";

export function OtherConfigEditors() {
  const {
    activeDomain,
    inventoryConfig,
    energyConfig,
    careConfig,
    homeConfig,
    updateInventoryConfig,
    updateEnergyConfig,
    updateCareConfig,
  } = useAdminStore();

  return (
    <>
      {activeDomain === "inventory" && (
        <Card>
          <CardHeader className="border-b border-border py-4">
            <CardTitle>Thông số Túi đồ &amp; Mở rộng (INVENTORY_CONFIG)</CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-border/80 bg-muted/35 p-4 space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Sức chứa mỗi ô đồ (MAX_STACK)
                </Label>
                <Input
                  type="number"
                  value={inventoryConfig.MAX_STACK}
                  onChange={(e) =>
                    updateInventoryConfig({
                      MAX_STACK: parseInt(e.target.value, 10) || 0,
                    })
                  }
                  className="font-mono text-base font-bold text-primary tabular-nums"
                />
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/35 p-4 space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Số ô cơ bản ban đầu (BASE_SLOTS)
                </Label>
                <Input
                  type="number"
                  value={inventoryConfig.BASE_SLOTS}
                  onChange={(e) =>
                    updateInventoryConfig({
                      BASE_SLOTS: parseInt(e.target.value, 10) || 0,
                    })
                  }
                  className="font-mono text-base font-bold text-primary tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-sm font-semibold text-foreground">
                Các bậc mở rộng túi đồ (bagUpgrades)
              </h4>
              <div className="rounded-xl border border-border overflow-hidden">
                <Table className="text-[13px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Bậc mở</TableHead>
                      <TableHead>Sức chứa mới</TableHead>
                      <TableHead>Cấp yêu cầu</TableHead>
                      <TableHead className="text-right">Chi phí Xu</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {inventoryConfig.bagUpgrades.map((u, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-semibold">
                          Nâng cấp #{i + 1}
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">
                          {u.slots} ô
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">
                          Lv {u.unlockLevel}
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-primary tabular-nums">
                          {u.costXu.toLocaleString("vi-VN")} Xu
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {activeDomain === "energy" && (
        <Card>
          <CardHeader className="border-b border-border py-4">
            <CardTitle>Quy tắc Thể lực &amp; Hồi phục (ENERGY_CONFIG)</CardTitle>
          </CardHeader>
          <CardContent className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              {
                key: "DEFAULT_MAX_ENERGY",
                label: "Thể lực tối đa ban đầu",
                val: energyConfig.DEFAULT_MAX_ENERGY,
                unit: "điểm",
              },
              {
                key: "PLANT_SEED_COST",
                label: "Tiêu hao khi gieo hạt",
                val: energyConfig.PLANT_SEED_COST,
                unit: "điểm",
              },
              {
                key: "CARE_PLOT_COST",
                label: "Tiêu hao khi chăm ô đất",
                val: energyConfig.CARE_PLOT_COST,
                unit: "điểm",
              },
              {
                key: "CARE_PLOT_XP",
                label: "XP khi chăm ô đất",
                val: energyConfig.CARE_PLOT_XP,
                unit: "XP",
              },
              {
                key: "CLEAR_WITHERED_COST",
                label: "Tiêu hao dọn cây héo",
                val: energyConfig.CLEAR_WITHERED_COST,
                unit: "điểm",
              },
              {
                key: "HARVEST_COST",
                label: "Tiêu hao khi thu hoạch",
                val: energyConfig.HARVEST_COST,
                unit: "điểm",
              },
              {
                key: "NATURAL_RECOVER_MINUTES",
                label: "Hồi phục tự nhiên",
                val: energyConfig.NATURAL_RECOVER_MINUTES,
                unit: "phút / điểm",
              },
              {
                key: "OVERNIGHT_HOURS",
                label: "Hồi đầy qua đêm (offline)",
                val: energyConfig.OVERNIGHT_HOURS,
                unit: "giờ",
              },
              {
                key: "FILL_TROUGH_COST",
                label: "Đổ đầy máng ăn",
                val: energyConfig.FILL_TROUGH_COST,
                unit: "điểm",
              },
            ].map((item) => (
              <div
                key={item.key}
                className="rounded-xl border border-border/80 bg-muted/35 p-3.5 space-y-1.5"
              >
                <Label className="text-xs text-muted-foreground">
                  {item.label}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    value={item.val}
                    onChange={(e) =>
                      updateEnergyConfig({
                        [item.key]: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="h-9 font-mono font-bold text-primary tabular-nums"
                  />
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {item.unit}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {activeDomain === "care" && (
        <Card>
          <CardHeader className="border-b border-border py-4">
            <CardTitle>
              Chăm sóc ô đất &amp; 3 Loại phân bón (CARE_CONFIG)
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5 space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Tỷ lệ sâu bệnh (0.0 – 1.0)
                </Label>
                <Input
                  type="number"
                  step={0.05}
                  min={0}
                  max={1}
                  value={careConfig.pestChance}
                  onChange={(e) =>
                    updateCareConfig({
                      pestChance: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="font-mono font-bold tabular-nums"
                />
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5 space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Tỷ lệ cỏ dại (0.0 – 1.0)
                </Label>
                <Input
                  type="number"
                  step={0.05}
                  min={0}
                  max={1}
                  value={careConfig.weedChance}
                  onChange={(e) =>
                    updateCareConfig({
                      weedChance: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="font-mono font-bold tabular-nums"
                />
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5 space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Héo sau (giây, 86400 = 24h)
                </Label>
                <Input
                  type="number"
                  value={careConfig.witherAfterSeconds}
                  onChange={(e) =>
                    updateCareConfig({
                      witherAfterSeconds: parseInt(e.target.value, 10) || 0,
                    })
                  }
                  className="font-mono font-bold tabular-nums"
                />
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5 space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Khai hoang ô thứ N: N × Xu
                </Label>
                <Input
                  type="number"
                  value={careConfig.plotExpand.xuPerIndex}
                  onChange={(e) =>
                    updateCareConfig({
                      plotExpand: {
                        xuPerIndex: parseInt(e.target.value, 10) || 0,
                        energy: careConfig.plotExpand.energy,
                      },
                    })
                  }
                  className="font-mono font-bold tabular-nums"
                />
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5 space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Thể lực khai hoang mỗi ô
                </Label>
                <Input
                  type="number"
                  value={careConfig.plotExpand.energy}
                  onChange={(e) =>
                    updateCareConfig({
                      plotExpand: {
                        xuPerIndex: careConfig.plotExpand.xuPerIndex,
                        energy: parseInt(e.target.value, 10) || 0,
                      },
                    })
                  }
                  className="font-mono font-bold tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-sm font-semibold text-foreground">
                Danh mục phân bón
              </h4>
              <div className="rounded-xl border border-border overflow-hidden">
                <Table className="text-[13px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Phân bón</TableHead>
                      <TableHead>Mã Code</TableHead>
                      <TableHead>Cấp mở</TableHead>
                      <TableHead>Giá mua</TableHead>
                      <TableHead className="text-right">
                        Giảm thời gian chín
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {Object.values(careConfig.fertilizers).map((f) => (
                      <TableRow key={f.code}>
                        <TableCell className="font-semibold">
                          {f.name}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {f.code}
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">
                          Lv {f.unlockLevel}
                        </TableCell>
                        <TableCell className="font-mono tabular-nums">
                          {f.priceXu} Xu
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-primary tabular-nums">
                          -{f.reduction * 100}%
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {activeDomain === "home" && (
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-border py-4">
            <CardTitle>
              Bậc nhà chính &amp; Mở khóa tiện ích (HOME_CONFIG)
            </CardTitle>
          </CardHeader>
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow>
                <TableHead>Cấp nhà</TableHead>
                <TableHead>Cấp mở khóa</TableHead>
                <TableHead>Chi phí Xu</TableHead>
                <TableHead>Thời gian xây</TableHead>
                <TableHead>Rương đồ</TableHead>
                <TableHead>Tiện ích mở khóa</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {homeConfig.houseLevels.map((h) => (
                <TableRow key={h.level}>
                  <TableCell className="font-semibold">
                    Nhà Cấp {h.level}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">
                    Lv {h.unlockLevel}
                  </TableCell>
                  <TableCell className="font-mono font-bold text-primary tabular-nums">
                    {h.costXu > 0
                      ? `${h.costXu.toLocaleString("vi-VN")} Xu`
                      : "Miễn phí"}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {h.buildMinutes > 0
                      ? `${h.buildMinutes} phút`
                      : "Ngay lập tức"}
                  </TableCell>
                  <TableCell className="font-mono font-semibold tabular-nums">
                    {h.chestSlots} ô
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {h.unlocks.join(", ")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
