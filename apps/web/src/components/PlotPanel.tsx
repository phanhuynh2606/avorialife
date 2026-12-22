"use client";

import { cropMastery, rotationBonus, CARE_CONFIG, CROPS_CONFIG, SEASON_NAMES, dryHarvestDue, type SeasonCode } from "@avoria/game-config";
import type { FarmPlotView, FarmTreeView } from "@avoria/game-client/bridge";
import { playSfx, playSound } from "@avoria/game-client/audio";
import React, { useEffect, useState } from "react";
import { api, ApiError, idempotentApi } from "../lib/api";
import { useEscape } from "../hooks/use-escape";
import { ItemIcon } from "./ItemIcon";
import type { VisitFarmData } from "./FriendsPanel";

import { GiPlantSeed, StatusIcon } from "./icons";
export interface FarmItem { code: string; name: string; type: string; quantity: number }
export interface TreeView extends FarmTreeView {
  name: string; ripe: boolean; harvests?: number; ancientAt?: number; wiltAt?: number; reviveXu?: number;
  source: "default" | "buy" | "story"; unlockLevel: number;
}

const LOW_STOCK = 3;

export function remaining(due: string | null, offset: number, now: number) {
  if (!due) return "—";
  const seconds = Math.max(0, Math.ceil((Date.parse(due) - now - offset) / 1000));
  // dạng đồng hồ gọn: 1:54 / 2:05:09
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), sec = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

interface PlotPanelProps {
  mastery?: Record<string, number>;
  plot: FarmPlotView;
  season?: SeasonCode;
  /** Toạ độ màn hình phía trên ô (cảnh 3D gửi qua openPlot) để đặt bảng ngay cạnh ô. */
  at: [number, number];
  items: FarmItem[];
  offset: number;
  visit?: Pick<VisitFarmData, "owner" | "steal" | "canRescueTrees"> | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
  /** Vẽ trước kết quả lên ô (lạc quan) trước khi server trả lời. */
  onPatch: (patch: Partial<FarmPlotView>) => void;
  /** Nhân vật diễn động tác ứng với thao tác (bridge playClip) */
  /** Nhân vật đi tới ô rồi mới chạy `run` (gửi server); bỏ trống = làm ngay */
  onWalk?: (clip: "digging" | "planting" | "watering" | "pick_fruit" | "nho_co" | "hai_khe", plotIndex: number, run: () => void) => void;
  onError: (message: string) => void;
  onGuildXp?: (message: string) => void;
  onBuySupplies?: (category: "seed" | "fert") => void;
  /** Cấp người chơi: đủ cấp vặt trộm thì ô chín của vườn bạn có nút Vặt. */
  level?: number;
}

type StealTarget = { plotIndex: number } | { treeCode: string };

/** Vặt trộm 1 đơn vị ở vườn người khác (ô chín hoặc cây có quả); chó canh có thể bắt và phạt Xu. */
function stealFrom(username: string, target: StealTarget, cycle?: string | null) {
  return api<{ caught: boolean; fine?: number; quantity?: number }>(`v1/farms/${encodeURIComponent(username)}/steal`, {
    method: "POST", body: JSON.stringify({ ...target, cycle: cycle ?? undefined }),
  }).then((r) => (r.caught
    ? `Chó canh sủa ầm lên! Bị bắt quả tang, nộp phạt ${r.fine ?? 0} Xu`
    : `✓ Vặt được ${r.quantity ?? 1} món, đã vào túi`));
}

interface StealActionProps extends Pick<PlotPanelProps, "onClose" | "onChanged" | "onError"> {
  visit: Pick<VisitFarmData, "owner" | "steal">;
  level: number;
  label: string;
  target: StealTarget;
  cycle: string | null;
  onWalk?: (run: () => void) => void;
}

function StealAction({ visit, level, label, target, cycle, onWalk, onClose, onChanged, onError }: StealActionProps) {
  const { owner, steal } = visit;
  if (!steal) return <div className="gp-empty">Chưa tải được điều kiện vặt trộm.</div>;
  if (level < steal.unlockLevel) return <div className="gp-empty">Vặt trộm mở từ Cấp {steal.unlockLevel}.</div>;
  if (owner.level < steal.unlockLevel) return <div className="gp-empty">Chủ vườn chưa đạt Cấp {steal.unlockLevel}.</div>;

  function pick() {
    onClose();
    const run = () => void stealFrom(owner.username, target, cycle)
      .then(onError, (e) => onError(e instanceof ApiError ? e.message : "Không vặt được."))
      .finally(() => void onChanged().catch(() => undefined));
    if (onWalk) onWalk(run);
    else run();
  }

  return <button type="button" className="gp-big" onClick={pick}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/icons/care/harvest.webp" alt="" width={26} height={26} /> {label} (−{steal.energyCost} Thể lực)
  </button>;
}

export function PlotPanel({ mastery = {}, plot, season, at, items, offset, visit, onClose, onChanged, onPatch, onWalk, onError, onGuildXp, onBuySupplies, level = 0 }: PlotPanelProps) {
  const visitUsername = visit?.owner.username;
  useEscape(onClose);
  const [now, setNow] = useState(() => Date.now());
  // Nhổ bỏ cây đang lớn: bấm lần 1 hỏi lại, lần 2 mới nhổ (không hoàn hạt)
  const [confirmUproot, setConfirmUproot] = useState(false);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  // Phản hồi ngay: vẽ trước kết quả dự kiến lên ô và đóng bảng, gửi server chạy nền (DB ở xa, mỗi thao tác ~1 giây);
  // server từ chối thì trang hoàn lại bằng dữ liệu thật và báo lỗi
  function progress(code: string) {
    const count = mastery[code] ?? 0;
    const {tier, target} = cropMastery(count, CARE_CONFIG);
    return <small>{["Tinh thông", "Đồng", "Bạc", "Vàng"][tier]} {count}/{target}</small>;
  }

  function act(path: string, body: object, patch: Partial<FarmPlotView>) {
    onClose();
    const care = (body as { action?: string }).action;
    const clip = path === "plant" || path === "fertilize" ? "planting" : path === "clear" ? "digging" : path === "harvest" ? "pick_fruit"
      : care === "WATER" ? "watering" : "nho_co";
    const run = () => send(path, body, patch);
    if (onWalk) onWalk(clip, plot.plotIndex, run);
    else run();
  }
  function send(path: string, body: object, patch: Partial<FarmPlotView>) {
    onPatch(patch);
    const url = visitUsername ? `v1/farms/${encodeURIComponent(visitUsername)}/help` : `v1/farming/${path}`;
    api<{ guildXpBonus?: number }>(url, { method: "POST", body: JSON.stringify({
      plotIndex: plot.plotIndex,
      ...(path === "clear" || visitUsername ? { plantedAt: plot.plantedAt ?? undefined } : {}),
      ...body,
    }) })
      .then(result => {
        if (path === "plant" || path === "harvest") playSound(path === "plant" ? "farm_dig" : "farm_pick");
        if (path === "care" && "action" in body && body.action === "WATER") playSfx("water");
        if (path === "care" && "action" in body && body.action !== "WATER") playSound("farm_weed");
        if (path === "fertilize") playSound("farm_fertilize");
        if (result?.guildXpBonus) onGuildXp?.(`+${result.guildXpBonus} XP phúc lợi HTX`);
      })
      .catch((e) => onError(e instanceof ApiError ? e.message : "Không thực hiện được thao tác."))
      .finally(() => void onChanged().catch(() => undefined));
  }
  const nowIso = () => new Date(Date.now() + offset).toISOString();
  const plant = (code: string) =>
    act("plant", { seedItemCode: code }, {
      // gieo xong đất ẩm sẵn; giờ chín tính như server (khô lại giữa chừng nếu không tưới)
      status: "GROWING", cropKey: code, plantedAt: nowIso(), hasWater: true, hasBug: false, hasWeed: false, fertilized: false,
      harvestDueAt: dryHarvestDue(new Date(Date.now() + offset), (CROPS_CONFIG[code]?.growSeconds ?? 60) * cropMastery(mastery[code] ?? 0, CARE_CONFIG).multiplier, CARE_CONFIG).toISOString(),
    });
  const EMPTY: Partial<FarmPlotView> = { status: "EMPTY", cropKey: null, plantedAt: null, harvestDueAt: null, hasWater: false, hasBug: false, hasWeed: false, fertilized: false };
  const seeds = items.filter((i) => i.code.startsWith("seed_") && i.quantity > 0)
    .sort((a, b) => (CROPS_CONFIG[a.code]?.unlockLevel ?? Infinity) - (CROPS_CONFIG[b.code]?.unlockLevel ?? Infinity));
  const fertilizers = items.filter((i) => i.code.startsWith("fert_") && i.quantity > 0);
  const seedStock = seeds.reduce((count, item) => {
    const cropSeason = CROPS_CONFIG[item.code]?.season;
    return !season || !cropSeason || cropSeason === season ? count + item.quantity : count;
  }, 0);
  const fertilizer = fertilizers[0];
  const crop = plot.cropKey ? CROPS_CONFIG[plot.cropKey] : undefined;
  const status = { EMPTY: "Đất trống", GROWING: "Đang lớn", READY: "Chín rồi!", WITHERED: "Héo mất rồi" }[plot.status];
  const t0 = plot.plantedAt ? Date.parse(plot.plantedAt) : 0, t1 = plot.harvestDueAt ? Date.parse(plot.harvestDueAt) : 0;
  const pct = t1 > t0 ? Math.min(100, Math.max(0, ((now + offset - t0) / (t1 - t0)) * 100)) : 0;
  // đặt bên phải ô, lệch lên trên; sát mép phải thì lật sang trái; luôn nằm trong màn hình
  const W = Math.min(304, window.innerWidth - 16);
  const rawLeft = at[0] + 28 + W > window.innerWidth - 8 ? at[0] - 28 - W : at[0] + 28;
  const left = Math.min(Math.max(8, rawLeft), Math.max(8, window.innerWidth - W - 8));
  const top = Math.min(Math.max(24, at[1] - 70), Math.max(24, window.innerHeight - 400));
  return <>
    {/* bấm ra ngoài bảng thì đóng (lớp trong suốt, không che cảnh) */}
    <div style={{ position: "fixed", inset: 0, zIndex: 19 }} onClick={onClose} />
    <section className="gp" role="dialog" aria-label={`Ô đất ${plot.plotIndex + 1}`} style={{ left, top }}>
      <div className="gp-ribbon">Ô đất {plot.plotIndex + 1}</div>
      <button type="button" className="gp-x" onClick={onClose} aria-label="Đóng">✕</button>
      <div className="gp-head">
        <span className="gp-crop">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {plot.status === "WITHERED" ? <img src="/icons/care/withered.webp" alt="" width={42} height={42} /> : plot.cropKey ? <ItemIcon code={plot.cropKey} size={42} /> :
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/icons/care/sow.webp" alt="" width={42} height={42} />}
        </span>
        <div>
          <div className="gp-name">{crop?.name ?? "Chưa trồng gì"}</div>
          {!visitUsername && crop && progress(crop.code)}
          {crop?.season && <span className="season-badge">Mùa {SEASON_NAMES[crop.season]}</span>}
          <div className={`gp-status s-${plot.status}`}>{status}</div>
        </div>
      </div>
      {plot.status === "GROWING" && (
        <div className="gp-bar">
          <i style={{ width: `${pct}%` }} />
          <span><StatusIcon.hourglass /> {remaining(plot.harvestDueAt, offset, now)}</span>
        </div>
      )}
      {plot.status === "GROWING" && (
        <div className="gp-flags">
          <span className={plot.hasWater ? "ok" : "bad"}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={plot.hasWater ? "/icons/care/moist.webp" : "/icons/care/dry.webp"} alt="" width={20} height={20} />
            {plot.hasWater ? "Đất ẩm" : "Khô"}
          </span>
          {plot.hasBug && (
            <span className="bad">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/care/pest.webp" alt="" width={20} height={20} /> Có sâu
            </span>
          )}
          {plot.hasWeed && (
            <span className="bad">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/care/weed.webp" alt="" width={20} height={20} /> Có cỏ
            </span>
          )}
          {plot.fertilized && (
            <span className="ok">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/care/fertilizer.webp" alt="" width={20} height={20} /> Đã bón
            </span>
          )}
        </div>
      )}
      {visit && plot.status === "READY" && (
        <StealAction visit={visit} level={level} label="Vặt trộm" target={{ plotIndex: plot.plotIndex }} cycle={plot.plantedAt}
          onWalk={onWalk && ((run) => onWalk("pick_fruit", plot.plotIndex, run))} onClose={onClose} onChanged={onChanged} onError={onError} />
      )}
      {visitUsername && plot.status !== "GROWING" && plot.status !== "READY" && (
        <div className="gp-empty">Đang thăm vườn — chỉ giúp tưới, bắt sâu, làm cỏ ô đang trồng.</div>
      )}
      {!visitUsername && plot.status === "EMPTY" && (seeds.length ? (
        <>
          <div className="gp-label">Chọn hạt để gieo</div>
          <div className="gp-seeds">
            {seeds.map((item) => {
              const bonus = rotationBonus(plot.lastFamily, CROPS_CONFIG[item.code]?.family, CARE_CONFIG);
              const cropSeason = CROPS_CONFIG[item.code]?.season;
              const offSeason = !!season && !!cropSeason && cropSeason !== season;
              return (
                <button type="button" key={item.code} className="gp-seed" onClick={() => plant(item.code)}
                  disabled={offSeason} title={offSeason ? "Chỉ gieo được đúng mùa" : item.name}>
                  <span className="ic"><ItemIcon code={item.code} size={40} /></span>
                  <b>{item.quantity}</b>
                  <small>{CROPS_CONFIG[item.code]?.name ?? item.name}</small>
                  {progress(item.code)}
                  {bonus > 0 && <small>Luân canh +{Math.round(bonus * 100)}% EXP</small>}
                  {cropSeason && <span className="season-badge">Mùa {SEASON_NAMES[cropSeason]}</span>}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className="gp-empty">
          Túi chưa có hạt giống.
        </div>
      ))}
      {!visitUsername && plot.status === "EMPTY" && seedStock <= LOW_STOCK && onBuySupplies && (
        <button type="button" className="gp-big" onClick={() => onBuySupplies("seed")}>Mua thêm hạt giống</button>
      )}
      {plot.status === "GROWING" && (!plot.hasWater || plot.hasBug || plot.hasWeed || (!visitUsername && !plot.fertilized && fertilizers.length > 0)) && (
        <div className="gp-acts">
          {!plot.hasWater && <GpAct icon="/icons/care/water.webp" label="Tưới" warn onClick={() => act("care", { action: "WATER" }, { hasWater: true })} />}
          {plot.hasBug && <GpAct icon="/icons/care/pesticide.webp" label="Bắt sâu" warn onClick={() => act("care", { action: "CURE_BUG" }, { hasBug: false })} />}
          {plot.hasWeed && <GpAct icon="/icons/care/shears.webp" label="Làm cỏ" warn onClick={() => act("care", { action: "WEED" }, { hasWeed: false })} />}
          {!visitUsername && !plot.fertilized && fertilizer && <GpAct icon="/icons/care/fertilizer.webp" label={`Bón (${fertilizer.quantity})`} onClick={() => act("fertilize", { fertilizerCode: fertilizer.code }, { fertilized: true })} />}
        </div>
      )}
      {!visitUsername && plot.status === "GROWING" && !plot.fertilized && (fertilizer?.quantity ?? 0) <= LOW_STOCK && onBuySupplies && (
        <button type="button" className="gp-big" onClick={() => onBuySupplies("fert")}>Mua thêm phân bón</button>
      )}
      {!visitUsername && plot.status === "GROWING" && (
        <button type="button" className="gp-big dull" onClick={() => confirmUproot ? act("clear", { uproot: true }, EMPTY) : setConfirmUproot(true)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/care/shovel.webp" alt="" width={26} height={26} /> {confirmUproot ? "Chắc chắn nhổ? Mất hạt đã gieo" : "Nhổ bỏ cây"}
        </button>
      )}
      {!visitUsername && plot.status === "READY" && (
        <button type="button" className="gp-big" onClick={() => act("harvest", {}, EMPTY)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/care/harvest.webp" alt="" width={26} height={26} /> Thu hoạch
        </button>
      )}
      {!visitUsername && plot.status === "WITHERED" && (
        <button type="button" className="gp-big dull" onClick={() => act("clear", {}, EMPTY)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/care/shovel.webp" alt="" width={26} height={26} /> Dọn cây héo
        </button>
      )}
    </section>
  </>;
}

/** Nút tròn có biểu tượng; `warn` = việc nên làm ngay (đất khô, có sâu/cỏ) thì sáng vàng và nhún nhẹ. */
function GpAct({ icon, label, onClick, warn }: { icon: string; label: string; onClick: () => void; warn?: boolean }) {
  return (
    <button type="button" className={`gp-act${warn ? " warn" : ""}`} onClick={onClick}>
      <span className="ic">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={icon} alt="" width={36} height={36} draggable={false} />
      </span>
      <span>{label}</span>
    </button>
  );
}


interface TreePanelProps extends Pick<PlotPanelProps, "visit" | "level" | "offset" | "onClose" | "onChanged" | "onError"> {
  tree: TreeView;
  onWalk?: (run: () => void) => void;
  canDig?: boolean;
}
export function TreePanel({ tree, offset, visit, level = 0, onClose, onChanged, onError, onWalk, canDig }: TreePanelProps) {
  useEscape(onClose);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  // hái chạy nền như ô đất: đóng bảng ngay, lỗi thì trang báo
  function harvest() {
    onClose();
    if (onWalk) onWalk(send);
    else send();
  }
  function send() {
    api("v1/trees/harvest", { method: "POST", body: JSON.stringify({ treeCode: tree.code }) })
      .then(() => playSound("farm_pick"))
      .catch((e) => onError(e instanceof ApiError ? e.message : "Không hái được quả."))
      .finally(() => void onChanged().catch(() => undefined));
  }
  function dig() {
    onClose();
    api<{ rewardXu: number }>("v1/trees/dig", { method: "POST" })
      .then((r) => onError(`Tìm được hộp thiếc của ông! Nhận Sổ Tay Ông Hai, +${r.rewardXu} Xu, danh hiệu Cháu Nội Ông Hai`))
      .catch((e) => onError(e instanceof ApiError ? e.message : "Chưa đào được."))
      .finally(() => void onChanged().catch(() => undefined));
  }
  async function revive() {
    onClose();
    const body = JSON.stringify({ treeCode: tree.code, readyAt: tree.readyAt });
    try {
      if (visit) {
        const result = await api<{ luck: number; dailyLuck: number }>(
          "v1/farms/" + encodeURIComponent(visit.owner.username) + "/rescue-tree", { method: "POST", body });
        onError(result.luck ? "Đã cứu cây, +1 Lộc (+1 uy tín)" : "Đã cứu cây. Hôm nay bạn đã đủ " + result.dailyLuck + " Lộc.");
      } else {
        await idempotentApi("v1/trees/revive", { method: "POST", body });
        onError("Đã hồi cây, giữ nguyên giờ quả chín.");
      }
    } catch (e) {
      onError(e instanceof ApiError ? e.message : "Chưa cứu được cây.");
    } finally { await onChanged().catch(() => undefined); }
  }
  const ripe = !tree.wilted && tree.owned && tree.readyAt !== null && Date.parse(tree.readyAt) <= now + offset;
  // cùng kiểu thẻ nổi với ô đất; cây không có toạ độ màn hình nên đặt giữa màn
  const due = tree.readyAt ? Date.parse(tree.readyAt) : 0;
  const pct = tree.owned && due ? Math.min(100, Math.max(0, 100 - ((due - now - offset) / (tree.cycleSeconds * 1000)) * 100)) : 0;
  const product = (tree as TreeView & { productCode?: string }).productCode;
  return <>
    <div style={{ position: "fixed", inset: 0, zIndex: 19 }} onClick={onClose} />
    <section className="gp" role="dialog" aria-label={tree.name} style={{ left: "50%", top: "40%", translate: "-50% -50%" }}>
      <div className="gp-ribbon">{tree.name}</div>
      <button type="button" className="gp-x" onClick={onClose} aria-label="Đóng">✕</button>
      <div className="gp-head">
        <span className="gp-crop">{product ? <ItemIcon code={product} size={42} /> : <GiPlantSeed />}</span>
        <div>
          <div className="gp-name">{tree.name}</div>
          <div className={`gp-status s-${ripe ? "READY" : "GROWING"}`}>{!tree.owned ? (tree.source === "buy" ? "Chưa trồng" : "Chưa mở") : tree.wilted ? "Đang héo" : ripe ? "Chín rồi!" : "Đang ra quả"}</div>
        </div>
      </div>
      {tree.owned && tree.source !== "story" && tree.harvests !== undefined && (
        <div className="gp-empty">{tree.ancient ? "Cổ thụ" : "Đã hái " + tree.harvests + " lứa · Cổ thụ sau " + tree.ancientAt + " lứa"}
          {tree.wiltAt && tree.harvests < tree.wiltAt ? " · Héo sau lứa " + tree.wiltAt : ""}
        </div>
      )}
      {tree.wilted && <>
        <div className="gp-empty">{visit ? "Bạn bè và vợ chồng có thể cứu cây." : "Nhờ bạn bè cứu miễn phí hoặc tự hồi."}</div>
        {(!visit || visit.canRescueTrees) && <button type="button" className="gp-big" onClick={revive}>
          <img src="/icons/care/water.webp" width={26} height={26} alt="" />
          {visit ? "Cứu cây" : "Tự hồi · " + tree.reviveXu + " Xu"}
        </button>}
      </>}
      {tree.owned && !tree.wilted && !ripe && (
        <div className="gp-bar"><i style={{ width: `${pct}%` }} /><span><StatusIcon.hourglass /> {remaining(tree.readyAt, offset, now)}</span></div>
      )}
      {/* Khế có sẵn, chỉ chờ đủ cấp; chỉ Táo/Cam mới bán cây giống */}
      {!tree.owned && !visit && tree.source !== "story" && <div className="gp-empty">{tree.source === "default" ? `Cây có sẵn trong vườn, hái quả được từ Cấp ${tree.unlockLevel}.` : "Bấm vào nhà rồi chọn Vườn cây để mua cây giống."}</div>}
      {ripe && visit && (
        <StealAction visit={visit} level={level} label="Vặt quả" target={{ treeCode: tree.code }} cycle={tree.readyAt}
          onWalk={onWalk} onClose={onClose} onChanged={onChanged} onError={onError} />
      )}
      {ripe && !visit && (
        <button type="button" className="gp-big" onClick={harvest}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/care/harvest.webp" alt="" width={26} height={26} /> Hái quả
        </button>
      )}
      {canDig && !visit && (
        <button type="button" className="gp-big dull" onClick={dig}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/care/shovel.webp" alt="" width={26} height={26} /> Đào gốc khế
        </button>
      )}
    </section>
  </>;
}
