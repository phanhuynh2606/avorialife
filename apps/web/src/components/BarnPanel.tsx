"use client";

import { CROPS_CONFIG, LIVESTOCK_CONFIG, barnOf, type BarnType, type Species } from "@avoria/game-config";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { loadPlayBag } from "../lib/play-inventory";
import { playSound, type SoundName } from "@avoria/game-client/audio";
import { Icon, StatusIcon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { DetailBar, GamePanel, ItemCard } from "./ui";

const ANIMAL_SOUND: Record<Species, SoundName> = { CHICKEN: "animal_chicken", DUCK: "animal_duck", COW: "animal_cow", PIG: "animal_pig", FISH: "fish_catch" };
const COLLECT_SOUND: Record<BarnType, SoundName> = { CHICKEN: "farm_egg", COW: "farm_milk", PIG: "animal_pig", FISH: "fish_catch" };
// Tiếng theo thao tác chuồng sau khi server nhận; xây/nâng/mua cám không có tiếng riêng
function barnSound(path: string, body: { species?: Species; type?: BarnType; mode?: string }) {
  if (path === "fill") playSound("farm_feed");
  else if (path === "butcher") playSound("farm_butcher");
  else if (path === "animals/buy" && body.species) playSound(ANIMAL_SOUND[body.species]);
  else if (path === "collect" && body.type) playSound(body.mode === "CUT" ? "farm_butcher" : COLLECT_SOUND[body.type]);
}

// cyclesDone/old: vòng đời (đủ lifespanCycles lứa thì già, chỉ còn Làm thịt)
type AnimalView = { id: string; species: Species; pendingCycles: number; readyAt: string | null; createdAt?: string; cyclesDone?: number; old?: boolean };
export type BarnView = { type: BarnType; tier: number; capacity: number; feedPortions: number; troughCapacity: number; animals: AnimalView[] };

const TITLE: Record<BarnType, string> = { CHICKEN: "Chuồng gà", COW: "Chuồng bò", PIG: "Chuồng lợn", FISH: "Ao cá" };

/** Bảng chuồng (v1/livestock): xây/nâng chuồng, mua con giống, mua cám, đổ máng, nhận sản phẩm. Giá chỉ để hiển thị, server quyết. */
export function BarnPanel({ type, level, offset, onClose, onChanged, onToast }: {
  type: BarnType;
  level: number;
  offset: number;
  onClose: () => void;
  onChanged: () => void;
  onToast: (msg: string) => void;
}) {
  const [barn, setBarn] = useState<BarnView | null | undefined>(undefined);
  const [loadErr, setLoadErr] = useState(false);
  // Số phần cám trong túi: nút mua chỉ bỏ vào túi, phải hiện số để người chơi biết bấm "Đổ" mới cho ăn
  const [feedInBag, setFeedInBag] = useState<number | null>(null);
  // Giữ key của thao tác chưa rõ kết quả (lỗi mạng): bấm lại cùng thao tác thì server trả kết quả cũ, không trừ 2 lần
  const pending = useRef<{ sig: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [now, setNow] = useState(() => Date.now() + offset);
  const [pick, setPick] = useState<string | null>(null);
  const owner = LIVESTOCK_CONFIG[type];
  const pond = type === "FISH";
  const species = (Object.values(LIVESTOCK_CONFIG)).filter((c) => barnOf(c) === type).sort((a, b) => a.unlockLevel - b.unlockLevel);

  const load = useCallback(async () => {
    try {
      const [all, bag] = await Promise.all([api<BarnView[]>("v1/livestock/barns"), loadPlayBag()]);
      setBarn(all.find((b) => b.type === type) ?? null);
      const feedCode = LIVESTOCK_CONFIG[type].feed?.code;
      setFeedInBag(bag.reduce((n, it) => (it.code === feedCode ? n + it.quantity : n), 0));
      setLoadErr(false);
    } catch {
      setLoadErr(true);
    }
  }, [type]);

  useEffect(() => {
    void load();
    const id = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(id);
  }, [load, offset]);

  // Thao tác có tiền/vật phẩm: lỗi mạng giữ key để thử lại an toàn; server đã trả lời (ApiError) thì bỏ key
  async function act(path: string, body: object, done?: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const sig = path + JSON.stringify(body);
    if (pending.current?.sig !== sig) pending.current = { sig, key: crypto.randomUUID() };
    try {
      await api(`v1/livestock/${path}`, { method: "POST", headers: { "Idempotency-Key": pending.current.key }, body: JSON.stringify(body) });
      pending.current = null;
      barnSound(path, body);
      if (done) onToast(done);
    } catch (e) {
      if (e instanceof ApiError) pending.current = null;
      onToast(e instanceof ApiError ? e.message : "Mất kết nối, bấm lại để thử tiếp.");
    } finally {
      // Thành công hay lỗi vẫn tải lại chuồng + HUD để thấy trạng thái thật
      await load();
      onChanged();
      busyRef.current = false;
      setBusy(false);
    }
  }

  // Đến readyAt là coi như có hàng: server quyết toán chu kỳ khi nhận
  const isReady = (a: AnimalView) => a.pendingCycles > 0 || (!!a.readyAt && Date.parse(a.readyAt) <= now);
  const ready = barn?.animals.filter(isReady).length ?? 0;
  const nextTier = owner.tiers?.find((t) => t.tier === (barn?.tier ?? 0) + 1);
  const buildTier = owner.tiers?.[0];
  const old = barn?.animals.filter((a) => a.old).length ?? 0;
  const butcher = { label: `Làm thịt (${old})`, disabled: busy || !old, onClick: () => void act("butcher", { type }) };
  const left = (a: AnimalView) => {
    if (isReady(a)) return "Có hàng!";
    if (a.old) return "Đã già";
    if (!a.readyAt) return "Đói";
    const s = Math.max(0, Math.ceil((Date.parse(a.readyAt) - now) / 1000));
    return <><StatusIcon.hourglass /> {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</>;
  };
  const full = !!barn && barn.animals.length >= barn.capacity;
  const troughFull = !!barn && barn.feedPortions >= barn.troughCapacity;
  const product = owner.product;
  // "1 Lúa Mì + 1 Ngô": nói rõ nông sản nào bị lấy khỏi túi khi đổ máng bằng nông sản
  const recipe = Object.entries(owner.feed?.cropRecipe ?? {})
    .map(([c, q]) => `${q} ${Object.values(CROPS_CONFIG).find((x) => x.productCode === c)?.name ?? c}`).join(" + ");

  // Thanh đáy theo thẻ đang chọn; chưa chọn thì là việc chính: nhận hàng
  function footer() {
    if (!barn) return undefined;
    const sp = species.find((c) => c.type === pick);
    if (sp) {
      const locked = level < sp.unlockLevel;
      return <DetailBar icon={<AnimalImg s={sp.type} size={44} />} name={`Con giống ${sp.name}`}
        meta={full ? (pond ? "Ao đã đầy, nâng bậc để thả thêm cá" : "Chuồng đã đầy, nâng bậc để nuôi thêm")
          : sp.kind === "MEAT" ? `Nuôi ${sp.cycleMinutes} phút rồi ${pond ? "thu cả mẻ" : "xuất chuồng"}`
          : `Ra ${sp.product?.name ?? "sản phẩm"} mỗi ${sp.cycleMinutes} phút` + (sp.lifespanCycles && sp.oldMeat ? ` · ${sp.lifespanCycles} lứa rồi già, làm thịt được ${sp.oldMeat.quantity} ${sp.oldMeat.name}` : "")}
        actionLabel={locked ? `Cần Cấp ${sp.unlockLevel}` : `Mua · ${fmt(sp.animalCostXu)} Xu`} actionDisabled={busy || full || locked} onAction={() => void act("animals/buy", { species: sp.type })} />;
    }
    if (pick === "upgrade" && nextTier)
      return <DetailBar icon={<AnimalImg s={type} size={44} />} name={`Nâng ${TITLE[type]?.toLowerCase()} bậc ${nextTier.tier}`}
        meta={`Nuôi tối đa ${nextTier.capacity} con · cần Cấp ${nextTier.unlockLevel}`}
        actionLabel={level < nextTier.unlockLevel ? `Cần Cấp ${nextTier.unlockLevel}` : `Nâng bậc · ${fmt(nextTier.costXu)} Xu`} actionDisabled={busy || level < nextTier.unlockLevel} onAction={() => void act("upgrade", { type })} />;
    const icon = product ? <ItemIcon code={product.code} size={44} /> : <AnimalImg s={type} size={44} />;
    if (owner.kind === "MEAT")
      return <DetailBar icon={icon} name={ready ? (pond ? `${ready} mẻ cá đã lớn` : `${ready} con đã lớn`) : (pond ? "Cá chưa lớn" : "Chưa có con nào lớn")}
        meta={pond ? `Bán cả mẻ hoặc mang ${owner.meat?.cut.name ?? "cá"} về` : "Bán nguyên con hoặc xẻ thịt mang về"}
        actionLabel={`${pond ? "Bán cả mẻ" : "Bán nguyên con"} (${ready})`} actionDisabled={busy || !ready} onAction={() => void act("collect", { type, mode: "WHOLE" })}
        extraAction={{ label: pond ? "Mang cá về" : "Xẻ thịt", disabled: busy || !ready, onClick: () => void act("collect", { type, mode: "CUT" }) }} />;
    // Có hàng thì nhận trước (con già vẫn còn lứa cuối chưa nhận); không thì Làm thịt là việc chính
    if (!ready && old)
      return <DetailBar icon={icon} name={`${old} con đã già`} meta="Hết lứa, không ăn cám nữa. Làm thịt để lấy thịt và chỗ trống nuôi con mới"
        actionLabel={butcher.label} actionDisabled={butcher.disabled} onAction={butcher.onClick} />;
    return <DetailBar icon={icon} name={ready ? `${ready} con có hàng` : "Chưa có hàng"} meta={ready ? `Nhận ${product?.name ?? "sản phẩm"} vào túi` : "Cho ăn đủ máng để vật nuôi ra hàng"}
      actionLabel={`${pond ? "Thu cá" : "Nhận hàng"} (${ready})`} actionDisabled={busy || !ready} onAction={() => void act("collect", { type })}
      extraAction={old ? butcher : undefined} />;
  }

  const boughtFeed = owner.feed &&
    `Đã mua 1 bao ${owner.feed.name} (${owner.feed.portionsPerBag} phần) vào túi, bấm "${pond ? "Rải" : "Đổ"} ${owner.feed.name}" để cho ăn`;

  return (
    <GamePanel title={TITLE[type] ?? "Chuồng"} icon={<AnimalImg s={type} size={72} />} onClose={onClose} footer={footer()}>
      {barn === undefined && (loadErr
        ? <div className="gpn-empty">Không tải được chuồng. <button type="button" className="gpn-btn alt" onClick={() => void load()}>Thử lại</button></div>
        : <div className="gpn-empty">Đang tải…</div>)}
      {barn === null && buildTier && (
        <div className="gpn-soon">
          <AnimalImg s={type} size={96} />
          <b>Chưa có {TITLE[type]?.toLowerCase()}</b>
          <p>{pond ? "Làm ao" : "Dựng chuồng"} để nuôi {species.map((c) => c.name).join(", ")}</p>
          <button type="button" className="gpn-btn gpn-big" disabled={busy || level < buildTier.unlockLevel} onClick={() => void act("build", { type })}>
            {level < buildTier.unlockLevel ? `Cần Cấp ${buildTier.unlockLevel}` : `${pond ? "Làm ao" : "Dựng chuồng"} · ${fmt(buildTier.costXu)} Xu`}
          </button>
        </div>
      )}
      {barn && (
        <>
          {/* máng ăn: thanh đầy/vơi + đổ máng; thức ăn mua ở Chú Sáu hoặc ngay đây */}
          {owner.feed && (
            <div className="brn-trough">
              <ItemIcon code={owner.feed.code} size={40} />
              <div className="brn-trough-bar">
                <b>{pond ? "Thức ăn trong ao" : "Máng ăn"} <span className="num">{barn.feedPortions}/{barn.troughCapacity}</span></b>
                {feedInBag !== null && <small className="brn-stock">Trong túi: <span className="num">{fmt(feedInBag)}</span> phần {owner.feed.name}</small>}
                <span className="brn-bar"><i style={{ width: `${Math.min(100, (barn.feedPortions / Math.max(1, barn.troughCapacity)) * 100)}%` }} /></span>
              </div>
              <button type="button" className="gpn-btn" disabled={busy || troughFull} title={pond ? `Rải ${owner.feed.name} trong túi vào ao` : `Đổ ${owner.feed.name} trong túi vào máng`} onClick={() => void act("fill", { type, useCrops: false })}>{pond ? "Rải" : "Đổ"} {owner.feed.name}</button>
              <button type="button" className="gpn-btn alt brn-crop" disabled={busy || troughFull} title={`Hết ${owner.feed.name} thì lấy nông sản trong túi: mỗi phần = ${recipe}`} onClick={() => void act("fill", { type, useCrops: true })}>
                {Object.keys(owner.feed.cropRecipe).map((c) => <ItemIcon key={c} code={c} size={22} />)} Đổ
              </button>
              <button type="button" className="gpn-btn alt brn-crop" disabled={busy} onClick={() => void act("feed/buy", { type, bags: 1 }, boughtFeed)} title={`Mua 1 bao ${owner.feed.name} (${owner.feed.portionsPerBag} phần) bỏ vào túi`}><ItemIcon code={owner.feed.code} size={22} /> Mua 1 bao · {fmt(owner.feed.bagPriceXu)} Xu</button>
            </div>
          )}
          <div className="brn-h">{pond ? "Trong ao" : "Trong chuồng"} <span className="num">{barn.animals.length}/{barn.capacity}</span></div>
          <div className="gpn-grid">
            {barn.animals.map((a) => (
              <ItemCard key={a.id} icon={<AnimalImg s={a.species} />} name={LIVESTOCK_CONFIG[a.species].name}
                sub={<>{left(a)}{LIVESTOCK_CONFIG[a.species].lifespanCycles && <> · Lứa {Math.min(a.cyclesDone ?? 0, LIVESTOCK_CONFIG[a.species].lifespanCycles!)}/{LIVESTOCK_CONFIG[a.species].lifespanCycles}</>}</>}
                selected={pick === null && isReady(a)} onClick={() => setPick(null)} />
            ))}
            {Array.from({ length: barn.capacity - barn.animals.length }, (_, i) => (
              <ItemCard key={`e${i}`} icon={<span className="brn-empty">＋</span>} name="Ô trống" sub="Mua con giống" onClick={() => setPick(species[0]!.type)} />
            ))}
          </div>
          <div className="brn-h">Mua & nâng cấp</div>
          <div className="gpn-grid">
            {species.map((c) => (
              <ItemCard key={c.type} icon={<AnimalImg s={c.type} />} name={c.name} sub={<><Icon.coin /> {fmt(c.animalCostXu)}</>}
                lockedLevel={c.unlockLevel > level ? c.unlockLevel : undefined} selected={pick === c.type} onClick={() => setPick(c.type)} />
            ))}
            {nextTier && (
              <ItemCard icon={<AnimalImg s={type} />} name={`Nâng bậc ${nextTier.tier}`} sub={<><Icon.coin /> {fmt(nextTier.costXu)}</>}
                lockedLevel={nextTier.unlockLevel > level ? nextTier.unlockLevel : undefined} selected={pick === "upgrade"} onClick={() => setPick("upgrade")} />
            )}
          </div>
        </>
      )}
    </GamePanel>
  );
}

const fmt = (n: number) => n.toLocaleString("vi-VN");
const ANIMAL_IMG: Record<string, string> = { CHICKEN: "chicken", DUCK: "duck", COW: "cow", PIG: "pig" };
// eslint-disable-next-line @next/next/no-img-element
const AnimalImg = ({ s, size = 64 }: { s: string; size?: number }) => {
  const fishProduct = LIVESTOCK_CONFIG.FISH.meat?.cut ?? LIVESTOCK_CONFIG.FISH.product;
  if (s === "FISH" && fishProduct) return <ItemIcon code={fishProduct.code} size={size} />;
  return <img src={`/icons/animals/${ANIMAL_IMG[s] ?? "chicken"}.webp`} alt="" width={size} height={size} draggable={false} />;
};
