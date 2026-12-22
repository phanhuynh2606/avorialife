"use client";

import { useCallback, useEffect, useState } from "react";
import { WARDROBE_CONFIG, type WardrobeConfig } from "@avoria/game-config";
import { api } from "../lib/api";
import type { WardrobeProfile } from "./wardrobe/profile";
import { Wardrobe } from "./wardrobe/Wardrobe";

/** Tiệm May Chị Lan: thử trước gương, mua món còn thiếu và mặc luôn ra phố. */
export function TailorPanel({ onChanged, onToast }: { onChanged(): Promise<void>; onToast(msg: string): void }) {
  const [data, setData] = useState<{ me: WardrobeProfile; cfg: WardrobeConfig } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const [snap, me] = await Promise.all([
      api<{ config: { wardrobe?: WardrobeConfig } }>("v1/config"),
      api<WardrobeProfile>("v1/characters/me"),
    ]);
    setData({ me, cfg: snap.config.wardrobe ?? WARDROBE_CONFIG });
  }, []);
  useEffect(() => {
    void load().catch(() => setFailed(true));
  }, [load]);

  const character = data?.me.character;
  if (!data || !character) return <p role="status">{failed || data ? "Chưa mở được tủ đồ Tiệm May" : "Đang tải tủ đồ…"}</p>;
  return (
    <div className="gpn-qlist">
      <p>Chị Lan: &quot;Thử trước gương đi em, ưng món nào thì mua món đó!&quot;</p>
      <Wardrobe saved={character.outfit} owned={character.wardrobe} level={data.me.player.level} cfg={data.cfg} stageHeight={300}
        onSaved={async (outfit) => {
          setData({ ...data, me: { ...data.me, character: { ...character, outfit } } });
          await onChanged();
        }} onToast={onToast} />
    </div>
  );
}
