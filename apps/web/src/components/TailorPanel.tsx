"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import type { CharacterLook } from "@avoria/contracts";
import { basePresetOf, CHARACTERS_CONFIG, type CharactersConfig } from "@avoria/game-config";
import { api, ApiError } from "../lib/api";

const Preview = dynamic(() => import("../app/create/Preview"), {
  ssr: false,
  loading: () => <p>Đang mở gương thử đồ…</p>,
});

type Me = {
  player: { level: number };
  character: (CharacterLook & {
    owned: string[];
    savedColors?: Record<string, CharacterLook["colors"]>;
  }) | null;
};

/** Tiệm May Chị Lan: thử 3D, mua bộ đồ mới (preset trả phí) và mặc/đổi màu ngay ngoài phố. */
export function TailorPanel({
  onChanged,
  onToast,
}: {
  onChanged(): Promise<void>;
  onToast(msg: string): void;
}) {
  const [cfg, setCfg] = useState<CharactersConfig>(CHARACTERS_CONFIG);
  const [me, setMe] = useState<Me | null>(null);
  const [look, setLook] = useState<CharacterLook | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async ({ keepPreview = false } = {}) => {
    const [snap, profile] = await Promise.all([
      api<{ config: { characters?: CharactersConfig } }>("v1/config"),
      api<Me>("v1/characters/me"),
    ]);
    const chars = snap.config.characters ?? CHARACTERS_CONFIG;
    setCfg(chars);
    setMe(profile);
    if (profile.character && !keepPreview) {
      setLook({ preset: profile.character.preset, colors: profile.character.colors });
    }
  }, []);

  useEffect(() => {
    void load().catch(() => setLoadFailed(true));
  }, [load]);

  if (!me?.character || !look) {
    return <p role="status">{loadFailed || me ? "Chưa mở được tủ đồ Tiệm May" : "Đang tải tủ đồ…"}</p>;
  }

  const level = me.player.level;
  const owned = new Set(me.character.owned);
  const myBase = basePresetOf(cfg, me.character.preset);
  const def = cfg.presets[look.preset];
  const needLevel = !!def && level < def.unlockLevel;
  const needBuy = !!def && def.priceXu > 0 && !owned.has(look.preset);
  const list = Object.entries(cfg.presets).filter(
    ([code, p]) => basePresetOf(cfg, code) === myBase && (p.enabled || code === me.character?.preset),
  );
  // Ưu tiên hàng Tiệm May (có giá / mở cấp sau) lên đầu danh sách để người chơi thấy đồ mới ngay
  const sorted = [...list].sort(([, a], [, b]) => Number(b.priceXu > 0) - Number(a.priceXu > 0));

  const run = async (fn: () => Promise<string>, options?: { keepPreview: boolean }) => {
    setBusy(true);
    try {
      onToast(await fn());
      await Promise.all([load(options), onChanged()]);
    } catch (e) {
      onToast(e instanceof ApiError ? e.message : "Thao tác chưa thành công");
    } finally {
      setBusy(false);
    }
  };

  const buy = () =>
    run(async () => {
      await api("v1/characters/me/presets/buy", {
        method: "POST",
        body: JSON.stringify({ preset: look.preset }),
      });
      return `✓ Đã mua ${def?.name ?? look.preset}! Bấm "Mặc bộ này" để thay ngay`;
    }, { keepPreview: true });

  const equip = () =>
    run(async () => {
      await api("v1/characters/me/look", {
        method: "PUT",
        body: JSON.stringify(look),
      });
      return `✓ Đã mặc ${def?.name ?? look.preset}`;
    });

  return (
    <div className="gpn-qlist">
      <p>
        Chị Lan: &quot;Thử trước gương đi em, bộ nào ưng thì mua rồi mặc luôn ra phố cho đẹp!&quot;
      </p>
      <Preview preset={{ id: look.preset, colors: look.colors, clip: "idle" }} orbit height={230} />
      <div className="gpn-row-wrap">
        {sorted.map(([code, p]) => {
          const isOwned = p.priceXu === 0 || owned.has(code);
          const tag = level < p.unlockLevel ? ` · Lv${p.unlockLevel}` : !isOwned ? ` · ${p.priceXu.toLocaleString("vi-VN")} Xu` : "";
          return (
            <button
              key={code}
              type="button"
              disabled={busy}
              className={code === look.preset ? "gpn-btn sm" : "gpn-btn sm alt"}
              onClick={() => {
                if (code === look.preset) return;
                const colors = me.character?.savedColors?.[code] ??
                  (me.character?.preset === code ? me.character.colors : p.defaultColors);
                setLook({ preset: code, colors });
              }}
            >
              {p.name}
              {tag}
            </button>
          );
        })}
      </div>
      {def?.recolor && (
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {(["top", "bottom", "hair"] as const).map((k) => (
            <label key={k} className="field">
              {{ top: "Áo", bottom: "Quần", hair: "Tóc" }[k]}{" "}
              <input
                type="color"
                disabled={busy}
                value={look.colors[k]}
                onChange={(e) => setLook({ ...look, colors: { ...look.colors, [k]: e.target.value } })}
              />
            </label>
          ))}
        </div>
      )}
      {needLevel && def ? (
        <button type="button" className="btn btn-primary" disabled>
          Mở ở Cấp {def.unlockLevel}
        </button>
      ) : needBuy && def ? (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void buy()}>
          {busy ? "Đang mua…" : `Mua ${def.name} · ${def.priceXu.toLocaleString("vi-VN")} Xu`}
        </button>
      ) : (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void equip()}>
          {busy ? "Đang thay…" : `Mặc ${def?.name ?? "bộ này"}`}
        </button>
      )}
    </div>
  );
}
