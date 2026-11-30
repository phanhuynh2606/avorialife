"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CharacterLook } from "@avoria/contracts";
import { basePresetOf, CHARACTERS_CONFIG, type CharactersConfig } from "@avoria/game-config";
import { AuthShell } from "../../components/AuthShell";
import { api, refreshSession } from "../../lib/api";

const Preview = dynamic(() => import("./Preview"), {
  ssr: false,
  loading: () => <p>Đang tải nhân vật…</p>,
});

type Me = { player: { level: number }; character: (CharacterLook & { appearanceSetAt: string | null; owned: string[] }) | null };

/** Chọn nhân vật lần đầu, sau đó mở lại để thử và mặc các bộ tương thích. */
export default function CreatePage() {
  const router = useRouter();
  // bản Admin đã publish; chưa tải xong thì dùng mặc định trong code
  const [cfg, setCfg] = useState<CharactersConfig>(CHARACTERS_CONFIG);
  const [me, setMe] = useState<Me | null>(null);
  const [look, setLook] = useState<CharacterLook>({ preset: CHARACTERS_CONFIG.defaultPreset, colors: CHARACTERS_CONFIG.presets[CHARACTERS_CONFIG.defaultPreset]!.defaultColors });
  const [clip, setClip] = useState("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    refreshSession().then(async (ok) => {
      if (!ok) return router.replace("/login");
      const [snap, profile] = await Promise.all([
        api<{ config: { characters: CharactersConfig } }>("v1/config"),
        api<Me>("v1/characters/me"),
      ]);
      setCfg(snap.config.characters);
      setMe(profile);
      if (profile.character?.appearanceSetAt) setLook({ preset: profile.character.preset, colors: profile.character.colors });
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
    setLook({ preset: code, colors: cfg.presets[code]!.defaultColors });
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
      <AuthShell title="Nhân vật" subtitle="" footer={null}>
        <p role="status">{error ?? "Đang tải nhân vật…"}</p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={first ? "Chọn nhân vật" : "Tủ đồ"} subtitle={first ? "Chọn nhân vật và màu áo, quần, tóc." : "Thử và mặc bộ đồ hợp với nhân vật của bạn."} footer={null}>
      <Preview preset={{ id: look.preset, colors: look.colors, clip }} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        {list.map(([code, p]) => (
          <button key={code} type="button" className={code === look.preset ? "btn btn-primary" : "btn"} onClick={() => pick(code)}>
            {p.name}
            {locked(code) ? ` · ${locked(code)}` : ""}
          </button>
        ))}
      </div>
      {def?.recolor ? (
        <div style={{ display: "flex", gap: 14, marginTop: 12 }}>
          {(["top", "bottom", "hair"] as const).map((k) => (
            <label key={k} className="field">
              {{ top: "Áo", bottom: "Quần", hair: "Tóc" }[k]}{" "}
              <input type="color" value={look.colors[k]} onChange={(e) => setLook({ ...look, colors: { ...look.colors, [k]: e.target.value } })} />
            </label>
          ))}
        </div>
      ) : (
        <p style={{ marginTop: 12 }}>Nhân vật này giữ màu trang phục gốc.</p>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
        {(["idle", "walk", "run", "waving", "jumping"] as const).map((c) => (
          <button key={c} type="button" className={c === clip ? "btn btn-primary" : "btn"} onClick={() => setClip(c)}>
            {{ idle: "Đứng", walk: "Đi", run: "Chạy", waving: "Vẫy tay", jumping: "Nhảy" }[c]}
          </button>
        ))}
      </div>
      {switching && (cfg.change.costXu > 0 || cfg.change.cooldownSec > 0) && (
        <p style={{ marginTop: 10 }}>
          Đổi nhân vật{cfg.change.costXu > 0 ? ` tốn ${cfg.change.costXu.toLocaleString("vi-VN")} Xu` : ""}
          {cfg.change.cooldownSec > 0 ? `, sau đó chờ ${Math.round(cfg.change.cooldownSec / 3600)} giờ mới đổi tiếp được` : ""}.
        </p>
      )}
      {error && (
        <div className="alert" role="alert" style={{ marginTop: 10 }}>
          {error}
        </div>
      )}
      <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
        {lock && def && level >= def.unlockLevel ? (
          <button className="btn btn-primary" type="button" disabled={busy} onClick={buy}>
            Mua {def.name} · {lock}
          </button>
        ) : (
          <button className="btn btn-primary" type="button" disabled={busy || !!lock || !me} onClick={save}>
            {busy ? "Đang lưu…" : first ? "Bắt đầu" : "Lưu"}
          </button>
        )}
        {!first && (
          <button className="btn" type="button" onClick={() => router.replace("/play")}>
            Quay lại
          </button>
        )}
      </div>
    </AuthShell>
  );
}
