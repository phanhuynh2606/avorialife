"use client";

import { useState } from "react";
import type { LivestockConfigItem } from "../../lib/admin-mock-data";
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
  Tabs,
} from "../ui";
import { cn } from "../../lib/utils";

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
  const { oldMeat } = animal;
  const [activeLivestockTab, setActiveLivestockTab] = useState<
    "animals" | "barns" | "feed"
  >("animals");
  if (activeDomain !== "livestock") return null;

  return (
    <div className="space-y-4">
      <Tabs
        items={[
          { id: "animals", label: "5 Loài vật nuôi" },
          { id: "barns", label: "Bậc chuồng trại (Tiers)" },
          { id: "feed", label: "Thức ăn & Máng ăn (Feed)" },
        ]}
        activeId={activeLivestockTab}
        onChange={(id) =>
          setActiveLivestockTab(id as "animals" | "barns" | "feed")
        }
      />

      {activeLivestockTab === "animals" && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          {/* Danh sách 5 loài */}
          <Card className="md:col-span-5 overflow-hidden">
            <CardHeader className="border-b border-border py-3.5">
              <CardTitle className="text-sm">Danh mục loài vật</CardTitle>
            </CardHeader>
            <ul className="divide-y divide-border/70">
              {Object.values(livestockMap).map((a) => {
                const isSel = selectedAnimal === a.type;
                return (
                  <li
                    key={a.type}
                    onClick={() => setSelectedAnimal(a.type)}
                    className={cn(
                      "px-4 py-3 cursor-pointer border-l-2 transition-colors",
                      isSel
                        ? "bg-primary/10 border-l-primary"
                        : "border-l-transparent hover:bg-muted/40",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {a.name}
                      </span>
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold",
                          a.kind === "PRODUCE"
                            ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                            : "bg-amber-500/12 text-amber-700 dark:text-amber-400",
                        )}
                      >
                        {a.kind}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                      Cấp {a.unlockLevel} · {a.animalCostXu} Xu
                      {a.barn ? ` (ở chuồng ${a.barn})` : ""}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          {/* Parameter Editor */}
          <Card className="md:col-span-7">
            <CardHeader className="flex flex-row items-start justify-between gap-2 border-b border-border pb-4">
              <div>
                <CardTitle>
                  {animal.name} ({animal.type})
                </CardTitle>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {animal.barn
                    ? `Sống chung chuồng ${animal.barn} (ADR-032)`
                    : `Chủ chuồng ${animal.type}`}{" "}
                  · Cấp mở khóa: Lv {animal.unlockLevel}
                </p>
              </div>
              <span className="rounded-md bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground">
                {animal.kind === "PRODUCE"
                  ? "Đẻ trứng / Cho sữa lặp lại"
                  : "Nuôi 1 lứa / Xuất chuồng"}
              </span>
            </CardHeader>

            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <Label className="text-xs">Giá con giống (Xu)</Label>
                  <Input
                    type="number"
                    value={animal.animalCostXu}
                    onChange={(e) =>
                      updateLivestockItem(animal.type, {
                        animalCostXu: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                  <span className="text-[11px] text-muted-foreground">
                    {animal.type === "COW"
                      ? "200 Xu (chuồng cấp 1 là 1.500 Xu)"
                      : "Giá mua tại tiệm"}
                  </span>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Chu kỳ sinh trưởng (phút)</Label>
                  <Input
                    type="number"
                    value={animal.cycleMinutes}
                    onChange={(e) =>
                      updateLivestockItem(animal.type, {
                        cycleMinutes: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                  <span className="text-[11px] text-muted-foreground">
                    Thời gian chờ thu hoạch
                  </span>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Thức ăn tiêu hao / chu kỳ</Label>
                  <Input
                    type="number"
                    value={animal.feedPerCycle}
                    onChange={(e) =>
                      updateLivestockItem(animal.type, {
                        feedPerCycle: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                  <span className="text-[11px] text-muted-foreground">
                    Phần cám / cỏ tiêu thụ
                  </span>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">XP nhận được / chu kỳ</Label>
                  <Input
                    type="number"
                    value={animal.xpPerCycle}
                    onChange={(e) =>
                      updateLivestockItem(animal.type, {
                        xpPerCycle: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                  <span className="text-[11px] text-muted-foreground">
                    Kinh nghiệm khi chăm/thu
                  </span>
                </div>
                {animal.kind === "PRODUCE" && oldMeat && (
                  <>
                    <label className="space-y-1 text-xs">
                      <span>Số lứa trước khi già</span>
                      <Input
                        type="number"
                        min={1}
                        value={animal.lifespanCycles ?? ""}
                        onChange={(e) =>
                          updateLivestockItem(animal.type, {
                            lifespanCycles: e.currentTarget.valueAsNumber || 0,
                          })
                        }
                      />
                    </label>
                    {(
                      [
                        ["code", "Mã vật phẩm"],
                        ["name", "Tên thịt"],
                        ["quantity", "Số lượng thịt / con già"],
                        ["sellXu", "Giá bán thịt / đơn vị (Xu)"],
                      ] as const
                    ).map(([field, label]) => {
                      const numeric = typeof oldMeat[field] === "number";
                      return (
                        <label key={field} className="space-y-1 text-xs">
                          <span>{label}</span>
                          <Input
                            type={numeric ? "number" : "text"}
                            min={
                              field === "quantity"
                                ? 1
                                : field === "sellXu"
                                  ? 0
                                  : undefined
                            }
                            value={oldMeat[field]}
                            onChange={(e) =>
                              updateLivestockItem(animal.type, {
                                oldMeat: {
                                  ...oldMeat,
                                  [field]: numeric
                                    ? e.currentTarget.valueAsNumber || 0
                                    : e.currentTarget.value,
                                },
                              })
                            }
                          />
                        </label>
                      );
                    })}
                  </>
                )}
              </div>

              <div className="rounded-xl border border-border/80 bg-muted/40 p-3.5 text-xs space-y-1.5">
                <div className="font-semibold text-foreground">
                  {animal.kind === "PRODUCE"
                    ? "Sản phẩm thu được"
                    : "Xuất chuồng & Xẻ thịt"}
                </div>
                {animal.product && (
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">
                      {animal.product.name} ({animal.product.code})
                    </span>
                    <strong className="font-mono tabular-nums text-foreground">
                      {animal.product.quantity} cái · Bán{" "}
                      {animal.product.sellXu} Xu/đv
                    </strong>
                  </div>
                )}
                {animal.meat && (
                  <div className="space-y-1 text-muted-foreground">
                    <div>
                      Bán nguyên con:{" "}
                      <strong className="font-mono text-foreground">
                        {animal.meat.wholeXu} Xu
                      </strong>
                    </div>
                    <div>
                      Xẻ thịt ({animal.meat.cut.name}):{" "}
                      <strong className="font-mono text-foreground">
                        {animal.meat.cut.quantity} miếng ·{" "}
                        {animal.meat.cut.sellXu} Xu/miếng
                      </strong>{" "}
                      (Tổng: {animal.meat.cut.quantity * animal.meat.cut.sellXu}{" "}
                      Xu)
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeLivestockTab === "barns" && (
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-border py-4">
            <CardTitle>Bậc chuồng trại theo loài chủ chuồng (ADR-026)</CardTitle>
          </CardHeader>
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow>
                <TableHead>Chuồng</TableHead>
                <TableHead>Bậc 1 (Mở khóa)</TableHead>
                <TableHead>Bậc 2 (Nâng cấp)</TableHead>
                <TableHead>Bậc 3 (Nâng cấp)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-semibold">
                  Chuồng Gà / Vịt (CHICKEN)
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 7 · 4 con · <strong>300 Xu</strong>
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 10 · 6 con · <strong>800 Xu</strong>
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 16 · 8 con · <strong>1.500 Xu</strong>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">
                  Chuồng Bò Sữa (COW)
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 12 · 4 con · <strong>1.500 Xu</strong>
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 14 · 6 con · <strong>2.500 Xu</strong>
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 18 · 8 con · <strong>4.000 Xu</strong>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">
                  Chuồng Heo (PIG)
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 14 · 4 con · <strong>1.200 Xu</strong>
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 16 · 6 con · <strong>2.000 Xu</strong>
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 20 · 8 con · <strong>3.500 Xu</strong>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">
                  Ao Cá Đồng (FISH)
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 17 · 4 con · <strong>2.500 Xu</strong>
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 18 · 6 con · <strong>4.000 Xu</strong>
                </TableCell>
                <TableCell className="tabular-nums">
                  Lv 20 · 8 con · <strong>6.500 Xu</strong>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      )}

      {activeLivestockTab === "feed" && (
        <Card className="overflow-hidden">
          <CardHeader className="border-b border-border py-4">
            <CardTitle>Thức ăn gia súc &amp; Công thức tự làm</CardTitle>
          </CardHeader>
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow>
                <TableHead>Thức ăn</TableHead>
                <TableHead>Mã Item</TableHead>
                <TableHead>Bao mua Shop (10 phần)</TableHead>
                <TableHead>Công thức tự làm (1 phần)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-semibold">Cám Gà / Vịt</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  feed_chicken
                </TableCell>
                <TableCell className="font-mono tabular-nums">50 Xu</TableCell>
                <TableCell>1 Lúa Mì (crop_wheat)</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">
                  Cỏ Khô (Bò Sữa)
                </TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  feed_cow
                </TableCell>
                <TableCell className="font-mono tabular-nums">150 Xu</TableCell>
                <TableCell>1 Lúa Mì + 1 Bắp Ngô</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">Cám Heo</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  feed_pig
                </TableCell>
                <TableCell className="font-mono tabular-nums">200 Xu</TableCell>
                <TableCell>1 Bắp Ngô + 1 Cà Rốt</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-semibold">Thính Cá</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  feed_fish
                </TableCell>
                <TableCell className="font-mono tabular-nums">100 Xu</TableCell>
                <TableCell>1 Bắp Ngô</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
