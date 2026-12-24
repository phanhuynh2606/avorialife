"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiRoutes, type Outfit } from "@avoria/contracts";
import { starterOutfit, WARDROBE_CONFIG, type WardrobeConfig } from "@avoria/game-config";
import { Icon } from "../../components/icons";
import { Segmented } from "../../components/Segmented";
import { PaletteRow, Wardrobe } from "../../components/wardrobe/Wardrobe";
import type { WardrobeProfile } from "../../components/wardrobe/profile";
import { api, refreshSession } from "../../lib/api";
import { prefetchGame } from "../../lib/loading-background";

const Preview = dynamic(() => import("./Preview"), {
  ssr: false,
  loading: () => <p className="gpn-empty">Đang tải nhân vật…</p>,
});

function CreateShell({
  title,
  subtitle,
  wide = false,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  wide?: boolean;
  onClose?: () => void;
  children: React.ReactNode;
}) {
  return (
    <main className="cc-page">
      <div className="cc-backdrop" aria-hidden>
        <div className="ls-cloud c1" />
        <div className="ls-cloud c2" />
        <div className="ls-cloud c3" />
        <div className="ls-hill back" />
        <div className="ls-hill front" />
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- logo tĩnh trong public/brand */}
      <img className="cc-logo" src="/brand/xomvuon-logo.webp" alt="Xóm Vườn" decoding="async" />
      <section className={`gpn ${wide ? "cc-panel-wide" : "gpn-sm"} cc-panel${onClose ? " has-close" : ""}`} aria-label={title}>
        <span className="gpn-icon" aria-hidden>
          <Icon.avatar />
        </span>
        <header className="gpn-head">
          <h2>{title}</h2>
          {subtitle && <p className="gpn-hint" style={{ margin: 0 }}>{subtitle}</p>}
        </header>
        {onClose && (
          <button type="button" className="gpn-x" onClick={onClose} aria-label="Quay lại">
            ✕
          </button>
        )}
        <div className="gpn-body">{children}</div>
      </section>
    </main>
  );
}

const BODIES = ["nam", "nu"] as const;
const PART = { hair: "Tóc", top: "Áo", bottom: "Quần", shoes: "Dép" } as Record<string, string>;

/** Lần đầu: chọn nam hoặc nữ rồi đổi màu bốn món cho sẵn. Các món khác mua sau ở Tủ đồ. */
function FirstLook({ onDone }: { onDone(): void }) {
  const [outfit, setOutfit] = useState<Outfit>(() => starterOutfit("nam"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api(`${ApiRoutes.CHARACTERS.BASE}/${ApiRoutes.CHARACTERS.ME_OUTFIT}`, { method: "PUT", body: JSON.stringify(outfit) });
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được, hãy thử lại.");
      setBusy(false);
    }
  }

  return (
    <div className="cc-layout">
      <div className="cc-stage">
        <Preview preset={{ id: "outfit", colors: { top: "", bottom: "", hair: "" }, clip: "idle", outfit }} view={[1.5, 1.35, 2.9, 0, 0.9, 0]} orbit height={400} />
      </div>
      <div className="cc-controls">
        <Segmented label="Nhân vật" value={outfit.body} options={BODIES} labels={{ nam: "Nam", nu: "Nữ" }} onChange={(body) => setOutfit(starterOutfit(body))} />
        {outfit.items.map((item) => (
          <PaletteRow key={item} outfit={outfit} item={item} name={PART[WARDROBE_CONFIG.items[item]!.slot]!}
            onPick={(id) => setOutfit({ ...outfit, colors: { ...outfit.colors, [item]: id } })} />
        ))}
        {error && <div className="gpn-err" role="alert">{error}</div>}
        <div className="cc-actions">
          <button className="gpn-btn" type="button" disabled={busy} onClick={() => void save()}>
            {busy ? "Đang lưu…" : "Bắt đầu"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Tạo nhân vật lần đầu; vào lại thì là Tủ đồ. */
export default function CreatePage() {
  const router = useRouter();
  const [cfg, setCfg] = useState<WardrobeConfig>(WARDROBE_CONFIG);
  const [me, setMe] = useState<WardrobeProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    refreshSession().then(async (ok) => {
      if (!ok) return router.replace("/login");
      const [snap, profile] = await Promise.all([
        api<{ config: { wardrobe?: WardrobeConfig } }>("v1/config"),
        api<WardrobeProfile>("v1/characters/me"),
      ]);
      if (snap.config.wardrobe) setCfg(snap.config.wardrobe);
      setMe(profile);
    }).catch(() => setFailed(true));
  }, [router]);
  useEffect(() => {
    router.prefetch("/play");
    // Nhường mẫu nhân vật hiện ra trước rồi mới tải phần vườn
    const id = setTimeout(prefetchGame, 1500);
    return () => clearTimeout(id);
  }, [router]);

  if (!me) {
    return (
      <CreateShell title="Nhân vật">
        {failed ? (
          <div className="gpn-err" role="alert">Không tải được nhân vật, hãy tải lại trang.</div>
        ) : (
          <p className="gpn-empty" role="status">Đang tải nhân vật…</p>
        )}
      </CreateShell>
    );
  }
  const { character } = me;
  if (!character?.appearanceSetAt) {
    return (
      <CreateShell title="Tạo nhân vật" subtitle="Chọn màu tóc, áo, quần và dép. Vào game có thêm nhiều bộ để sắm." wide>
        <FirstLook onDone={() => router.replace("/play")} />
      </CreateShell>
    );
  }
  return (
    <CreateShell title="Tủ đồ" subtitle="Bấm món nào thử món đó, ưng rồi hãy mua." wide onClose={() => router.replace("/play")}>
      <Wardrobe saved={character.outfit} owned={character.wardrobe} level={me.player.level} cfg={cfg} stageHeight={420}
        onSaved={(outfit) => setMe({ ...me, character: { ...character, outfit } })} onToast={setToast} />
      {toast && <p className="gpn-hint" role="status">{toast}</p>}
    </CreateShell>
  );
}
