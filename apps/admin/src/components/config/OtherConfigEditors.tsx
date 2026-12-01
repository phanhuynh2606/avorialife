"use client";

import { useAdminStore } from "../../lib/admin-store";
import {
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
      {/* DOMAIN 3: TÚI ĐỒ (INVENTORY) */}
      {activeDomain === "inventory" && (
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid #E3E6E1",
            borderRadius: "12px",
            padding: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
            Thông số Túi đồ &amp; Mở rộng (INVENTORY_CONFIG)
          </h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "16px",
            }}
          >
            <div
              style={{
                padding: "14px",
                backgroundColor: "#F6F7F5",
                borderRadius: "8px",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
              }}
            >
              <Label className="text-xs text-[#59615A]">
                Sức chứa mỗi ô đồ (MAX_STACK)
              </Label>
              <Input
                type="number"
                value={inventoryConfig.MAX_STACK}
                onChange={(e) =>
                  updateInventoryConfig({
                    MAX_STACK: parseInt(e.target.value) || 0,
                  })
                }
                className="h-[38px] text-base font-bold text-[#1E6B47] bg-white"
              />
            </div>
            <div className="p-3.5 bg-[#F6F7F5] rounded-lg flex flex-col gap-1.5">
              <Label className="text-xs text-[#59615A]">
                Số ô cơ bản ban đầu (BASE_SLOTS)
              </Label>
              <Input
                type="number"
                value={inventoryConfig.BASE_SLOTS}
                onChange={(e) =>
                  updateInventoryConfig({
                    BASE_SLOTS: parseInt(e.target.value) || 0,
                  })
                }
                className="h-[38px] text-base font-bold text-[#1E6B47] bg-white"
              />
            </div>
          </div>

          <div>
            <h4
              style={{
                margin: "12px 0 8px",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Các bậc mở rộng túi đồ (bagUpgrades - Tăng dần)
            </h4>
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                  <TableHead className="px-3 h-9">Bậc mở</TableHead>
                  <TableHead className="px-3 h-9">Sức chứa mới</TableHead>
                  <TableHead className="px-3 h-9">Cấp yêu cầu</TableHead>
                  <TableHead className="px-3 h-9 text-right">
                    Chi phí Xu
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventoryConfig.bagUpgrades.map((u, i) => (
                  <TableRow key={i}>
                    <TableCell className="px-3 py-2.5 font-semibold">
                      Nâng cấp #{i + 1}
                    </TableCell>
                    <TableCell className="px-3 py-2.5">{u.slots} ô</TableCell>
                    <TableCell className="px-3 py-2.5">
                      Lv {u.unlockLevel}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-right font-bold text-[#1E6B47]">
                      {u.costXu.toLocaleString("vi-VN")} Xu
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* DOMAIN 4: THỂ LỰC (ENERGY) */}
      {activeDomain === "energy" && (
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid #E3E6E1",
            borderRadius: "12px",
            padding: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
            Quy tắc Thể lực &amp; Hồi phục (ENERGY_CONFIG)
          </h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "12px",
            }}
          >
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
                style={{
                  padding: "12px",
                  backgroundColor: "#F6F7F5",
                  borderRadius: "8px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <Label className="text-xs text-[#59615A]">{item.label}</Label>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    value={item.val}
                    onChange={(e) =>
                      updateEnergyConfig({
                        [item.key]: parseInt(e.target.value) || 0,
                      })
                    }
                    className="h-[34px] px-2 text-sm font-bold text-[#14502F] bg-white"
                  />
                  <span className="text-xs text-[#59615A] whitespace-nowrap">
                    {item.unit}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* DOMAIN 5: CHĂM SÓC & PHÂN BÓN (CARE) */}
      {activeDomain === "care" && (
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid #E3E6E1",
            borderRadius: "12px",
            padding: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
            Chăm sóc ô đất &amp; 3 Loại phân bón (CARE_CONFIG)
          </h3>
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 bg-[#F6F7F5] rounded-lg flex flex-col gap-1">
              <Label className="text-xs text-[#59615A]">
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
                className="h-[34px] px-2 text-sm font-bold bg-white"
              />
            </div>
            <div className="p-3 bg-[#F6F7F5] rounded-lg flex flex-col gap-1">
              <Label className="text-xs text-[#59615A]">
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
                className="h-[34px] px-2 text-sm font-bold bg-white"
              />
            </div>
            <div className="p-3 bg-[#F6F7F5] rounded-lg flex flex-col gap-1">
              <Label className="text-xs text-[#59615A]">
                Héo sau (giây, 86400 = 24h)
              </Label>
              <Input
                type="number"
                value={careConfig.witherAfterSeconds}
                onChange={(e) =>
                  updateCareConfig({
                    witherAfterSeconds: parseInt(e.target.value) || 0,
                  })
                }
                className="h-[34px] px-2 text-sm font-bold bg-white"
              />
            </div>
          </div>

          <div>
            <h4
              style={{
                margin: "12px 0 8px",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              Danh mục phân bón
            </h4>
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                  <TableHead className="px-3 h-9">Phân bón</TableHead>
                  <TableHead className="px-3 h-9">Mã Code</TableHead>
                  <TableHead className="px-3 h-9">Cấp mở</TableHead>
                  <TableHead className="px-3 h-9">Giá mua</TableHead>
                  <TableHead className="px-3 h-9 text-right">
                    Giảm thời gian chín
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {Object.values(careConfig.fertilizers).map((f) => (
                  <TableRow key={f.code}>
                    <TableCell className="px-3 py-2.5 font-semibold">
                      {f.name}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 font-mono">
                      {f.code}
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      Lv {f.unlockLevel}
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      {f.priceXu} Xu
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-right font-bold text-[#1E6B47]">
                      -{f.reduction * 100}%
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* DOMAIN 6: NÂNG CẤP NHÀ (HOME) */}
      {activeDomain === "home" && (
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid #E3E6E1",
            borderRadius: "12px",
            padding: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}>
            Bậc nhà chính &amp; Mở khóa tiện ích (HOME_CONFIG)
          </h3>
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow className="bg-[#F6F7F5] hover:bg-[#F6F7F5]">
                <TableHead className="px-3 h-10">Cấp nhà</TableHead>
                <TableHead className="px-3 h-10">Cấp mở khóa</TableHead>
                <TableHead className="px-3 h-10">Chi phí Xu</TableHead>
                <TableHead className="px-3 h-10">Thời gian xây</TableHead>
                <TableHead className="px-3 h-10">Rương đồ</TableHead>
                <TableHead className="px-3 h-10">Tiện ích mở khóa</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {homeConfig.houseLevels.map((h) => (
                <TableRow key={h.level}>
                  <TableCell className="p-3 font-semibold">
                    Nhà Cấp {h.level}
                  </TableCell>
                  <TableCell className="p-3">Lv {h.unlockLevel}</TableCell>
                  <TableCell className="p-3 font-bold text-[#1E6B47]">
                    {h.costXu > 0
                      ? `${h.costXu.toLocaleString("vi-VN")} Xu`
                      : "Miễn phí"}
                  </TableCell>
                  <TableCell className="p-3">
                    {h.buildMinutes > 0
                      ? `${h.buildMinutes} phút`
                      : "Ngay lập tức"}
                  </TableCell>
                  <TableCell className="p-3">
                    <b>{h.chestSlots} ô</b>
                  </TableCell>
                  <TableCell className="p-3">{h.unlocks.join(", ")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
