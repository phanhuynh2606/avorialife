"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CharacterLook } from "@avoria/contracts";
import { basePresetOf, CHARACTERS_CONFIG, type CharactersConfig } from "@avoria/game-config";
import { Icon } from "../../components/icons";
import { api, refreshSession } from "../../lib/api";

const Preview = dynamic(() => import("./Preview"), {
  ssr: false,
  loading: () => <p className="gpn-empty">Đang tải nhân vật…</p>,
});

type Me = { player: { level: number }; character: (CharacterLook & {
  appearanceSetAt: string | null;
  owned: string[];
  savedColors?: Record<string, CharacterLook["colors"]>;
}) | null };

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
      <img className="cc-logo" src="/brand/official.webp" alt="Avoria Life" decoding="async" />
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

/** Chọn nhân vật lần đầu, sau đó mở lại để thử và mặc các bộ tương thích. */
export default function CreatePage() {
  const router = useRouter();
  // bản Admin đã publish; chưa tải xong thì dùng mặc định trong code
  const [cfg, setCfg] = useState<CharactersConfig>(CHARACTERS_CONFIG);
  const [me, setMe] = useState<Me | null>(null);
  const [look, setLook] = useState<CharacterLook>({ preset: CHARACTERS_CONFIG.defaultPreset, colors: CHARACTERS_CONFIG.presets[CHARACTERS_CONFIG.defaultPreset]!.defaultColors });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    refreshSession().then(async (ok) => {
      if (!ok) return router.replace("/login");
      const [snap, profile] = await Promise.all([
        api<{ config: { characters: CharactersConfig } }>("v1/config"),
        api<Me>("v1/characters/me"),
      ]);
      const chars = snap.config.characters;
      setCfg(chars);
      setMe(profile);
      if (profile.character?.appearanceSetAt) {
        setLook({ preset: profile.character.preset, colors: profile.character.colors });
      } else {
        const defPreset = chars.presets[chars.defaultPreset];
        if (defPreset) setLook({ preset: chars.defaultPreset, colors: defPreset.defaultColors });
      }
    }).catch(() => setError("Không tải được danh sách nhân vật, hãy tải lại trang."));
  }, [router]);

  const level = me?.player.level ?? 1;
  const owned = new Set(me?.character?.owned ?? []);
  const def = cfg.presets[look.preset];
  const first = !me?.character?.appearanceSetAt;
  const locked = (code: string) => {
    const p = cfg.presets[code]!;
    if (level < p.unlockLevel) return `Cấp ${p.unlockLevel}`;
    if (p.priceXu > 0 && !owned.has(code)) return `${p.priceXu.toLocaleString("vi-VN")} Xu`;
    return null;
  };
  // Lần đầu chỉ hiện nhân vật gốc miễn phí; về sau chỉ hiện đúng nhân vật gốc + các bộ trang phục của nhân vật đó
  const myBase = me?.character && basePresetOf(cfg, me.character.preset);
  const list = Object.entries(cfg.presets).filter(([code, p]) =>
    first
      ? p.enabled && !p.basePreset && p.priceXu === 0 && p.unlockLevel <= 1
      : basePresetOf(cfg, code) === myBase && (p.enabled || code === me?.character?.preset),
  );

  function pick(code: string) {
    if (code === look.preset) return;
    const colors = me?.character?.savedColors?.[code] ??
      (me?.character?.preset === code ? me.character.colors : cfg.presets[code]!.defaultColors);
    setLook({ preset: code, colors });
  }

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được, hãy thử lại.");
    } finally {
      setBusy(false);
    }
  }

  const buy = () =>
    run(async () => {
      await api("v1/characters/me/presets/buy", { method: "POST", body: JSON.stringify({ preset: look.preset }) });
      setMe(await api<Me>("v1/characters/me"));
    });
  const save = () =>
    run(async () => {
      await api("v1/characters/me/look", { method: "PUT", body: JSON.stringify(look) });
      router.replace("/play");
    });

  const lock = locked(look.preset);
  const switching = !first && look.preset !== me?.character?.preset;
  if (!me) {
    return (
      <CreateShell title="Nhân vật">
        {error ? (
          <div className="gpn-err" role="alert">
            {error}
          </div>
        ) : (
          <p className="gpn-empty" role="status">
            Đang tải nhân vật…
          </p>
        )}
      </CreateShell>
    );
  }

  return (
    <CreateShell
      title={first ? "Chọn nhân vật" : "Tủ đồ"}
      subtitle={first ? "Chọn nhân vật và màu áo, quần, tóc." : "Thử và mặc bộ đồ hợp với nhân vật của bạn."}
      wide
      onClose={first ? undefined : () => router.replace("/play")}
    >
      <div className="cc-layout">
        <div className="cc-stage">
          <Preview preset={{ id: look.preset, colors: look.colors, clip: "idle" }} orbit height={340} view={[1.5, 1.25, 2.75]} />
        </div>
        <div className="cc-controls">
          <div className="gpn-section">
            <h3>{first ? "Mẫu nhân vật" : "Trang phục"}</h3>
            <div className="cc-presets">
              {list.map(([code, p]) => (
                <button key={code} type="button" className={code === look.preset ? "gpn-btn" : "gpn-btn alt"} onClick={() => pick(code)}>
                  {p.name}
                  {locked(code) ? ` · ${locked(code)}` : ""}
                </button>
              ))}
            </div>
          </div>
          {def?.recolor ? (
            <div className="gpn-section">
              <h3>Màu trang phục &amp; tóc</h3>
              <div className="cc-colors">
                {(["top", "bottom", "hair"] as const).map((k) => (
                  <label key={k} className="cc-color">
                    <input type="color" value={look.colors[k]} onChange={(e) => setLook({ ...look, colors: { ...look.colors, [k]: e.target.value } })} />
                    <span>{{ top: "Áo", bottom: "Quần", hair: "Tóc" }[k]}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <div className="gpn-section">
              <p>Nhân vật này giữ màu trang phục gốc.</p>
            </div>
          )}
          {switching && (cfg.change.costXu > 0 || cfg.change.cooldownSec > 0) && (
            <div className="gpn-section">
              <p>
                Đổi nhân vật{cfg.change.costXu > 0 ? ` tốn ${cfg.change.costXu.toLocaleString("vi-VN")} Xu` : ""}
                {cfg.change.cooldownSec > 0 ? `, sau đó chờ ${Math.round(cfg.change.cooldownSec / 3600)} giờ mới đổi tiếp được` : ""}.
              </p>
            </div>
          )}
          {error && (
            <div className="gpn-err" role="alert">
              {error}
            </div>
          )}
          <div className="cc-actions">
            {lock && def && level >= def.unlockLevel ? (
              <button className="gpn-btn" type="button" disabled={busy} onClick={buy}>
                Mua {def.name} · {lock}
              </button>
            ) : (
              <button className="gpn-btn" type="button" disabled={busy || !!lock || !me} onClick={save}>
                {busy ? "Đang lưu…" : first ? "Bắt đầu" : "Lưu"}
              </button>
            )}
            {!first && (
              <button className="gpn-btn alt" type="button" onClick={() => router.replace("/play")}>
                Quay lại
              </button>
            )}
          </div>
        </div>
      </div>
    </CreateShell>
  );
}
