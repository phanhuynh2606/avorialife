"use client";

import { useEffect, useRef, useState } from "react";
import { playSound, type SoundName } from "@avoria/game-client/audio";
import { HOME_CONFIG } from "@avoria/game-config";
import { api, idempotentApi, ApiError } from "../../lib/api";
import { DetailBar, GamePanel, ItemCard } from "../ui";
import { Icon, StatusIcon } from "../icons";
import { remaining } from "../PlotPanel";

type House = {
  level: number;
  chestSlots: number;
  next: { level: number; unlockLevel: number; costXu: number; buildMinutes: number; unlocks: string[] } | null;
  building: { toLevel: number; finishAt: string } | null;
};
type Tree = { wilted?: boolean; ancient?: boolean; reviveXu: number; code: string; name: string; source: string; unlockLevel: number; saplingXu?: number; owned: boolean; ripe: boolean; readyAt: string | null };

const UNLOCK_LABEL: Record<string, string> = { chest: "Nhà kho", kitchen: "Lò nấu thứ hai" };
const HOUSE_IMG = (lv: number) => `/icons/home/house_${lv}.webp`;
const TREE_IMG: Record<string, string> = { tree_apple: "/icons/home/tree_apple.webp", tree_orange: "/icons/home/tree_orange.webp" };
// Cấp 1 có sẵn lúc tạo nhân vật; các cấp sau lấy từ config nhà (server vẫn là nơi quyết định giá/điều kiện)
const LEVELS = [{ level: 1, unlockLevel: 1, costXu: 0, buildMinutes: 0, chestSlots: 0, unlocks: [] as string[] }, ...HOME_CONFIG.houseLevels];
const fmt = (n: number) => n.toLocaleString("vi-VN");
// eslint-disable-next-line @next/next/no-img-element
const Img = ({ src, size = 64 }: { src: string; size?: number }) => <img src={src} alt="" width={size} height={size} draggable={false} />;

/** Nhà & Vườn: tab Nhà (các cấp nhà dạng thẻ, nâng cấp xây theo giờ) và tab Vườn cây (mua cây giống, hái quả). */
export function HomeSheet({ onEnter, level, offset, onClose, onChanged, onHouseLevel }: {
  onEnter(): void;
  level: number;
  offset: number;
  onClose(): void;
  onChanged(): Promise<void>;
  onHouseLevel(level: number): void;
}) {
  const [tab, setTab] = useState<"house" | "trees">("house");
  const [house, setHouse] = useState<House | null>(null);
  const [trees, setTrees] = useState<Tree[]>([]);
  const [pick, setPick] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  async function load() {
    const [h, t] = await Promise.all([api<House>("v1/home/house"), api<{ trees: Tree[] }>("v1/trees")]);
    setHouse(h);
    setTrees(t.trees.filter((x) => x.source === "buy"));
    onHouseLevel(h.level);
  }
  useEffect(() => { load().catch(() => setError("Không tải được thông tin nhà.")); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // xây xong theo giờ: tới hạn thì tải lại để nhà trong cảnh đổi cấp
  const doneAt = house?.building ? Date.parse(house.building.finishAt) : 0;
  const built = !!doneAt && doneAt <= now + offset;
  useEffect(() => { if (built) void load().catch(() => undefined); }, [built]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(path: string, body?: object, sound?: SoundName) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    try {
      await idempotentApi(path, { method: "POST", body: body ? JSON.stringify(body) : undefined });
      if (sound) playSound(sound);
      await load();
      await onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không thực hiện được.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  function footer() {
    if (!house) return null;
    if (tab === "house") {
      const l = LEVELS.find((x) => String(x.level) === pick) ?? LEVELS.find((x) => x.level === (house.building?.toLevel ?? house.next?.level)) ?? LEVELS.find((x) => x.level === house.level)!;
      const unlocks = l.unlocks.map((u) => UNLOCK_LABEL[u] ?? u).join(", ");
      const meta = [l.chestSlots ? `Nhà kho ${l.chestSlots} ô` : "", unlocks ? `mở ${unlocks}` : ""].filter(Boolean).join(" · ") || "Nhà khởi đầu";
      const icon = <Img src={HOUSE_IMG(l.level)} size={44} />;
      if (house.building?.toLevel === l.level)
        return <DetailBar icon={icon} name={`Nhà cấp ${l.level}`} meta={`Đang xây · xong sau ${remaining(house.building.finishAt, offset, now)}`} actionLabel="Đang xây…" actionDisabled onAction={() => undefined} />;
      if (l.level <= house.level) return <DetailBar icon={icon} name={`Nhà cấp ${l.level}`} meta={meta} actionLabel="Đã có" actionDisabled onAction={() => undefined} />;
      const isNext = l.level === house.level + 1 && !house.building;
      return <DetailBar icon={icon} name={`Nhà cấp ${l.level}`} meta={`${meta} · xây ${l.buildMinutes} phút`}
        actionLabel={level < l.unlockLevel ? `Cần Cấp ${l.unlockLevel}` : isNext ? `Nâng cấp · ${fmt(l.costXu)} Xu` : "Nâng cấp lần lượt"}
        actionDisabled={busy || !isNext || level < l.unlockLevel} onAction={() => void run("v1/home/house/upgrade")} />;
    }
    const t = trees.find((x) => x.code === pick);
    if (!t) return <div className="gpn-foot-hint">Chọn một cây để trồng hoặc hái quả. Cây trồng xong mọc ngay trong vườn.</div>;
    const icon = <Img src={TREE_IMG[t.code] ?? ""} size={44} />;
    if (!t.owned)
      return <DetailBar icon={icon} name={t.name} meta="Mua cây giống, trồng ở góc trái vườn" actionLabel={level < t.unlockLevel ? `Cần Cấp ${t.unlockLevel}` : `Trồng · ${fmt(t.saplingXu ?? 0)} Xu`}
        actionDisabled={busy || level < t.unlockLevel} onAction={() => void run("v1/trees/plant", { treeCode: t.code }, "farm_dig")} />;
    if (t.wilted) return <DetailBar icon={icon} name={t.name} meta="Đang héo · Nhờ bạn cứu miễn phí hoặc tự hồi"
      actionLabel={"Tự hồi · " + t.reviveXu + " Xu"} actionDisabled={busy}
      onAction={() => void run("v1/trees/revive", { treeCode: t.code, readyAt: t.readyAt })} />;
    return <DetailBar icon={icon} name={t.name} meta={t.ripe ? "Quả chín rồi!" : `Chín sau ${remaining(t.readyAt, offset, now)}`}
      actionLabel="Hái quả" actionDisabled={busy || !t.ripe} onAction={() => void run("v1/trees/harvest", { treeCode: t.code }, "farm_pick")} />;
  }

  return (
    <GamePanel title="Nhà & Vườn" icon={<Img src={HOUSE_IMG(house?.level ?? 1)} size={72} />} onClose={onClose}
      tabs={[{ id: "house", label: "Nhà" }, { id: "trees", label: "Vườn cây", badge: trees.filter((t) => t.ripe).length || undefined }]}
      tab={tab} onTab={(id) => { setTab(id as "house" | "trees"); setPick(null); }} footer={footer()}>
      {process.env.NEXT_PUBLIC_ROOM_PREVIEW === "1" && tab === "house" && <button className="gpn-btn" onClick={onEnter}>Vào nhà</button>}
      {error && <div className="gpn-alert" role="alert">{error}</div>}
      {!house ? <div className="gpn-empty">Đang tải…</div> : (
        <div className="gpn-grid">
          {tab === "house"
            ? LEVELS.map((l) => (
              <ItemCard key={l.level} icon={<Img src={HOUSE_IMG(l.level)} />} name={process.env.NEXT_PUBLIC_ROOM_PREVIEW === "1" ? ["Nhà tranh một gian", "Nhà ba gian, phòng rộng hơn", "Hai tầng, có bếp và ban công"][l.level - 1]! : `Nhà cấp ${l.level}`}
                sub={house.building?.toLevel === l.level ? <><StatusIcon.hourglass /> {remaining(house.building.finishAt, offset, now)}</>
                  : l.level <= house.level ? (l.level === house.level ? "Đang ở" : "Đã xây")
                  : <><Icon.coin /> {fmt(l.costXu)}</>}
                lockedLevel={l.level > house.level && level < l.unlockLevel ? l.unlockLevel : undefined}
                selected={pick === String(l.level)} onClick={() => setPick(String(l.level))} />
            ))
            : trees.map((t) => (
              <ItemCard key={t.code} icon={<Img src={TREE_IMG[t.code] ?? ""} />} name={t.ancient ? t.name + " · Cổ thụ" : t.name}
                sub={!t.owned ? <><Icon.coin /> {fmt(t.saplingXu ?? 0)}</> : t.wilted ? "Đang héo" : t.ripe ? "Chín rồi!" : <><StatusIcon.hourglass /> {remaining(t.readyAt, offset, now)}</>}
                lockedLevel={!t.owned && level < t.unlockLevel ? t.unlockLevel : undefined}
                selected={pick === t.code} onClick={() => setPick(t.code)} />
            ))}
        </div>
      )}
    </GamePanel>
  );
}
