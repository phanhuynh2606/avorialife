"use client";

// Thanh thao tác cả vườn (PD-21, mở ở cấp batchUnlockLevel): Thu hết / Chăm hết / Gieo hết, gọi POST v1/farming/batch.
import {
  CARE_CONFIG, CROPS_CONFIG, SEASON_NAMES, dryHarvestDue, type SeasonCode,
} from "@avoria/game-config";
import type { FarmPlotView } from "@avoria/game-client/bridge";
import { playSfx } from "@avoria/game-client/audio";
import { useState } from "react";
import { api, ApiError } from "../lib/api";
import { ItemIcon } from "./ItemIcon";

type Item = { code: string; name: string; quantity: number };
type Result = {
  results: { plotIndex: number; ok: boolean; action: string; guildXpBonus?: number }[];
  stopped?: string;
};
const EMPTY: Partial<FarmPlotView> = {
  status: "EMPTY",
  cropKey: null,
  plantedAt: null,
  harvestDueAt: null,
  hasWater: false,
  hasBug: false,
  hasWeed: false,
  fertilized: false,
};

export function BatchBar({
  plots,
  season,
  level,
  items,
  offset,
  onPatch,
  onDone,
  onToast,
}: {
  plots: FarmPlotView[];
  season?: SeasonCode;
  level: number;
  items: Item[];
  offset: number;
  onPatch: (patches: Map<number, Partial<FarmPlotView>>) => void;
  onDone: () => void;
  onToast: (text: string) => void;
}) {
  const [seedMenu, setSeedMenu] = useState(false);
  const [open, setOpen] = useState(false);
  const locked = level < CARE_CONFIG.batchUnlockLevel;
  const ready = plots.filter((p) => p.status === "READY");
  const needCare = plots.filter(
    (p) => p.status === "GROWING" && (!p.hasWater || p.hasBug || p.hasWeed),
  );
  const empty = plots.filter((p) => p.status === "EMPTY");
  const seeds = items.filter(
    (i) => i.code.startsWith("seed_") && i.quantity > 0,
  ).sort((a, b) => (CROPS_CONFIG[a.code]?.unlockLevel ?? Infinity) - (CROPS_CONFIG[b.code]?.unlockLevel ?? Infinity));
  if (!ready.length && !needCare.length && !empty.length) return null;

  // vẽ trước lên các ô rồi gửi lô chạy nền; server dừng giữa chừng (hết Thể lực…) thì lần tải lại hoàn về dữ liệu thật
  function run(
    action: "HARVEST" | "CARE" | "PLANT",
    targets: FarmPlotView[],
    patch: Partial<FarmPlotView>,
    verb: string,
    seedCode?: string,
  ) {
    setSeedMenu(false);
    setOpen(false);
    onPatch(new Map(targets.map((p) => [p.plotIndex, patch])));
    api<Result>("v1/farming/batch", {
      method: "POST",
      headers: { "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ action, seedCode }),
    })
      .then((r) => {
        const done = new Set(
          r.results.filter((x) => x.ok).map((x) => x.plotIndex),
        ).size;
        // Một tiếng cho cả lô, kể cả khi server dừng giữa chừng.
        if (done > 0 && action === "PLANT") playSfx("plant");
        if (done > 0 && action === "HARVEST") playSfx("harvest");
        if (action === "CARE" && r.results.some((row) => row.ok && row.action === "WATER")) playSfx("water");
        const left = targets.length - done;
        const bonus = r.results.reduce((sum, row) => sum + (row.guildXpBonus ?? 0), 0);
        const guildXp = bonus > 0 ? ` · +${bonus} XP phúc lợi HTX` : "";
        onToast(
          r.stopped || left > 0
            ? `${verb} ${done} ô${guildXp} · còn ${left} ô chưa làm${r.stopped ? `: ${r.stopped}` : ""}`
            : `✓ ${verb} ${done} ô${guildXp}`,
        );
      })
      .catch((e) =>
        onToast(
          e instanceof ApiError ? e.message : "Không thực hiện được thao tác.",
        ),
      )
      .finally(onDone);
  }

  const lock = locked ? (
    <span className="bb-lock">🔒 Cấp {CARE_CONFIG.batchUnlockLevel}</span>
  ) : null;
  return (
    // gom vào 1 nút tròn "Làm nhanh" góc phải dưới; bấm mới bung các nút, chấm đỏ báo có ô chín
    <div className="bb">
      <button
        type="button"
        className={`bb-main${open ? " on" : ""}`}
        aria-expanded={open}
        aria-label="Làm nhanh cả vườn"
        onClick={() => {
          setOpen((v) => !v);
          setSeedMenu(false);
        }}
      >
        <span className="bb-ic">
          {/* eslint-disable-next-line @next/next/no-img-element -- icon tĩnh nhỏ trong public/icons */}
          <img src="/icons/actions/item_harvest_basket.webp" alt="" width={32} height={32} draggable={false} />
        </span>
        <small>Làm nhanh</small>
        {ready.length > 0 && !open && <b className="bb-dot">{ready.length}</b>}
      </button>
      {open && (
        <div className="bb-list">
          {ready.length > 0 && (
            <button
              type="button"
              className="bb-btn hot"
              disabled={locked}
              onClick={() => run("HARVEST", ready, EMPTY, "Đã thu")}
            >
              <span className="ic">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icons/care/harvest.webp" alt="" width={22} height={22} draggable={false} />
              </span>{" "}
              Thu hết <b>{ready.length}</b>
              {lock}
            </button>
          )}
          {needCare.length > 0 && (
            <button
              type="button"
              className="bb-btn"
              disabled={locked}
              title="Tưới nước, bắt sâu và làm cỏ tất cả ô cần chăm"
              onClick={() =>
                run(
                  "CARE",
                  needCare,
                  { hasWater: true, hasBug: false, hasWeed: false },
                  "Đã chăm",
                )
              }
            >
              <span className="ic">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icons/care/water.webp" alt="" width={22} height={22} draggable={false} />
              </span>{" "}
              Chăm hết <b>{needCare.length}</b>
              {lock}
            </button>
          )}
          {empty.length > 0 && (
            <div className="bb-wrap">
              <button
                type="button"
                className="bb-btn"
                disabled={locked}
                onClick={() => setSeedMenu((v) => !v)}
              >
                <span className="ic">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/icons/care/sow.webp" alt="" width={22} height={22} draggable={false} />
                </span>{" "}
                Gieo hết <b>{empty.length}</b>
                {lock}
              </button>
              {seedMenu && (
                <div className="bb-menu">
                  {seeds.length ? (
                    seeds.map((s) => {
                      const cropSeason = CROPS_CONFIG[s.code]?.season;
                      const offSeason = !!season && !!cropSeason && cropSeason !== season;
                      return (
                        <button
                          type="button"
                          key={s.code}
                          className="gp-seed"
                          title={offSeason ? "Chỉ gieo được đúng mùa" : s.name}
                          disabled={offSeason}
                          onClick={() => {
                            const now = new Date(Date.now() + offset);
                            const patch: Partial<FarmPlotView> = {
                              status: "GROWING",
                              cropKey: s.code,
                              plantedAt: now.toISOString(),
                              hasWater: true,
                              hasBug: false,
                              hasWeed: false,
                              fertilized: false,
                              harvestDueAt: dryHarvestDue(
                                now,
                                CROPS_CONFIG[s.code]?.growSeconds ?? 60,
                                CARE_CONFIG,
                              ).toISOString(),
                            };
                            run(
                              "PLANT",
                              empty.slice(0, s.quantity),
                              patch,
                              "Đã gieo",
                              s.code,
                            );
                          }}
                        >
                          <span className="ic">
                            <ItemIcon code={s.code} size={36} />
                          </span>
                          <b>{s.quantity}</b>
                          <small>{CROPS_CONFIG[s.code]?.name ?? s.name}</small>
                          {cropSeason && <span className="season-badge">Mùa {SEASON_NAMES[cropSeason]}</span>}
                        </button>
                      );
                    })
                  ) : (
                    <div className="gp-empty" style={{ gridColumn: "1 / -1" }}>Túi chưa có hạt giống, ghé Chú Sáu mua nhé!</div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
