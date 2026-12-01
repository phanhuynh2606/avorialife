"use client";

import { CROPS_CONFIG, LIVESTOCK_CONFIG, barnOf, type BarnType, type Species } from "@avoria/game-config";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { Icon } from "./icons";
import { ItemIcon } from "./ItemIcon";
import { DetailBar, GamePanel, ItemCard } from "./ui";

type AnimalView = { id: string; species: Species; pendingCycles: number; readyAt: string | null; createdAt?: string };
export type BarnView = { type: BarnType; tier: number; capacity: number; feedPortions: number; troughCapacity: number; animals: AnimalView[] };

const BABY_ANIMAL_SCALE = 0.58;

/** Vật nuôi mới mua lớn dần trong chu kỳ đầu, chỉ áp dụng khi hiển thị. */
export function animalGrowthScale(a: AnimalView, now: number) {
  const cfg = LIVESTOCK_CONFIG[a.species];
  const cycleMs = cfg.cycleMinutes * 60_000;
  if (cfg.kind === "MEAT") {
    if (a.pendingCycles > 0) return 1;
    if (!a.readyAt) return BABY_ANIMAL_SCALE;
    const p = Math.min(1, Math.max(0, 1 - (Date.parse(a.readyAt) - now) / cycleMs));
    return BABY_ANIMAL_SCALE + (1 - BABY_ANIMAL_SCALE) * p;
  }
  if (!a.createdAt) return 1;
  const p = Math.min(1, Math.max(0, (now - Date.parse(a.createdAt)) / cycleMs));
  return BABY_ANIMAL_SCALE + (1 - BABY_ANIMAL_SCALE) * p;
}

const TITLE: Record<BarnType, string> = { CHICKEN: "Chuồng gà", COW: "Chuồng bò", PIG: "Chuồng lợn", FISH: "Ao cá" };

/** Bảng chuồng (v1/livestock): xây/nâng chuồng, mua con giống, mua cám, đổ máng, nhận sản phẩm. Giá chỉ để hiển thị, server quyết. */
export function BarnPanel({ type, level, offset, onClose, onChanged, onError }: {
  type: BarnType;
  level: number;
  offset: number;
  onClose: () => void;
  onChanged: () => void;
  onError: (msg: string) => void;
}) {
  const [barn, setBarn] = useState<BarnView | null | undefined>(undefined);
  const [loadErr, setLoadErr] = useState(false);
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
      const all = await api<BarnView[]>("v1/livestock/barns");
      setBarn(all.find((b) => b.type === type) ?? null);
      setLoadErr(false);
    } catch {
      setLoadErr(true);
    }
  }, [type]);

  useEffect(() => {
    void load();
    const id = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(id);
  }, [load, offset, onError]);

  // Thao tác có tiền/vật phẩm: lỗi mạng giữ key để thử lại an toàn; server đã trả lời (ApiError) thì bỏ key
  async function act(path: string, body: object) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    const sig = path + JSON.stringify(body);
    if (pending.current?.sig !== sig) pending.current = { sig, key: crypto.randomUUID() };
    try {
      await api(`v1/livestock/${path}`, { method: "POST", headers: { "Idempotency-Key": pending.current.key }, body: JSON.stringify(body) });
      pending.current = null;
    } catch (e) {
      if (e instanceof ApiError) pending.current = null;
      onError(e instanceof ApiError ? e.message : "Mất kết nối, bấm lại để thử tiếp.");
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
  const left = (a: AnimalView) => {
    if (isReady(a)) return "Có hàng!";
    if (!a.readyAt) return "Đói";
    const s = Math.max(0, Math.ceil((Date.parse(a.readyAt) - now) / 1000));
    return `⏳ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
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
    if (sp)
      return <DetailBar icon={<AnimalImg s={sp.type} size={44} />} name={`Con giống ${sp.name}`}
        meta={full ? (pond ? "Ao đã đầy, nâng bậc để thả thêm cá" : "Chuồng đã đầy, nâng bậc để nuôi thêm") : `Ra ${sp.product?.name ?? "sản phẩm"} sau ${sp.cycleMinutes} phút mỗi lứa`}
        actionLabel={`Mua · ${fmt(sp.animalCostXu)} Xu`} actionDisabled={busy || full} onAction={() => void act("animals/buy", { species: sp.type })} />;
    if (pick === "upgrade" && nextTier)
      return <DetailBar icon={<AnimalImg s={type} size={44} />} name={`Nâng ${TITLE[type]?.toLowerCase()} bậc ${nextTier.tier}`}
        meta={`Nuôi tối đa ${nextTier.capacity} con · cần Cấp ${nextTier.unlockLevel}`}
        actionLabel={`Nâng bậc · ${fmt(nextTier.costXu)} Xu`} actionDisabled={busy} onAction={() => void act("upgrade", { type })} />;
    const icon = product ? <ItemIcon code={product.code} size={44} /> : <AnimalImg s={type} size={44} />;
    if (owner.kind === "MEAT")
      return <DetailBar icon={icon} name={ready ? `${ready} con đã lớn` : "Chưa có con nào lớn"} meta="Bán nguyên con hoặc xẻ thịt mang về"
        actionLabel={`Bán nguyên con (${ready})`} actionDisabled={busy || !ready} onAction={() => void act("collect", { type, mode: "WHOLE" })}
        extraAction={{ label: "Xẻ thịt", disabled: busy || !ready, onClick: () => void act("collect", { type, mode: "CUT" }) }} />;
    return <DetailBar icon={icon} name={ready ? `${ready} con có hàng` : "Chưa có hàng"} meta={ready ? `Nhận ${product?.name ?? "sản phẩm"} vào túi` : "Cho ăn đủ máng để vật nuôi ra hàng"}
      actionLabel={`${pond ? "Thu cá" : "Nhận hàng"} (${ready})`} actionDisabled={busy || !ready} onAction={() => void act("collect", { type })} />;
  }

  return (
    <GamePanel title={TITLE[type] ?? "Chuồng"} icon={<AnimalImg s={type} size={72} />} onClose={onClose} footer={footer()}>
      {barn === undefined && (loadErr
        ? <div className="gpn-empty">Không tải được chuồng. <button type="button" className="gpn-btn alt" onClick={() => void load()}>Thử lại</button></div>
        : <div className="gpn-empty">Đang tải…</div>)}
      {barn === null && owner.tiers && (
        <div className="gpn-soon">
          <AnimalImg s={type} size={96} />
          <b>Chưa có {TITLE[type]?.toLowerCase()}</b>
          <p>{pond ? "Làm ao" : "Dựng chuồng"} để nuôi {species.map((c) => c.name).join(", ")} · cần Cấp {owner.tiers[0]!.unlockLevel}</p>
          <button type="button" className="gpn-btn gpn-big" disabled={busy} onClick={() => void act("build", { type })}>{pond ? "Làm ao" : "Dựng chuồng"} · {fmt(owner.tiers[0]!.costXu)} Xu</button>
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
                <span className="brn-bar"><i style={{ width: `${Math.min(100, (barn.feedPortions / Math.max(1, barn.troughCapacity)) * 100)}%` }} /></span>
              </div>
              <button type="button" className="gpn-btn" disabled={busy || troughFull} title={pond ? `Rải ${owner.feed.name} trong túi vào ao` : `Đổ ${owner.feed.name} trong túi vào máng`} onClick={() => void act("fill", { type, useCrops: false })}>{pond ? "Rải" : "Đổ"} {owner.feed.name}</button>
              <button type="button" className="gpn-btn alt brn-crop" disabled={busy || troughFull} title={`Hết ${owner.feed.name} thì lấy nông sản trong túi: mỗi phần = ${recipe}`} onClick={() => void act("fill", { type, useCrops: true })}>
                {Object.keys(owner.feed.cropRecipe).map((c) => <ItemIcon key={c} code={c} size={22} />)} Đổ
              </button>
              <button type="button" className="gpn-btn alt brn-crop" disabled={busy} onClick={() => void act("feed/buy", { type, bags: 1 })}title={`Mua 1 bao ${owner.feed.name} (${owner.feed.portionsPerBag} phần)`}><ItemIcon code={owner.feed.code} size={22} /> +1 · {fmt(owner.feed.bagPriceXu)}</button>
            </div>
          )}
          <div className="brn-h">{pond ? "Trong ao" : "Trong chuồng"} <span className="num">{barn.animals.length}/{barn.capacity}</span></div>
          <div className="gpn-grid">
            {barn.animals.map((a) => (
              <ItemCard key={a.id} icon={<AnimalImg s={a.species} />} name={LIVESTOCK_CONFIG[a.species].name} sub={left(a)}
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
  const fishProduct = LIVESTOCK_CONFIG.FISH.product;
  if (s === "FISH" && fishProduct) return <ItemIcon code={fishProduct.code} size={size} />;
  return <img src={`/icons/animals/${ANIMAL_IMG[s] ?? "chicken"}.webp`} alt="" width={size} height={size} draggable={false} />;
};
