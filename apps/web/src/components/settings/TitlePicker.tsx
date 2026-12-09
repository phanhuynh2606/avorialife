"use client";

import { ApiRoutes } from "@avoria/contracts";
import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { GameSelect } from "../GameSelect";

interface TitlesView { active: string | null; titles: { code: string; name: string; owned: boolean }[] }

/** Chọn danh hiệu đã có (mọi nguồn: quầy vé, thư sự kiện, HTX) để hiện trên đầu. */
export function TitlePicker({ onChanged }: { onChanged?: () => void }) {
  const [view, setView] = useState<TitlesView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<TitlesView>(ApiRoutes.RETENTION.TITLES).then(setView, (e) =>
      setError(e instanceof ApiError ? e.message : "Không tải được danh hiệu."));
  }, []);
  const owned = view?.titles.filter((t) => t.owned) ?? [];

  async function choose(code: string | null) {
    setBusy(true); setError("");
    try {
      await api(ApiRoutes.RETENTION.TITLE_ACTIVE, { method: "POST", body: JSON.stringify({ code }) });
      setView((v) => (v ? { ...v, active: code } : v));
      onChanged?.();
    } catch (e) { setError(e instanceof ApiError ? e.message : "Không đổi được danh hiệu."); }
    finally { setBusy(false); }
  }

  return (
    <div className="gpn-section">
      <b className="gpn-label">Danh hiệu</b>
      {error && <div className="gpn-err">{error}</div>}
      {view && !owned.length && <small className="gpn-hint">Chưa có danh hiệu. Đổi ở Quầy Đổi Quà hoặc nhận từ sự kiện.</small>}
      {owned.length > 0 && (
        <label>
          Hiện trên đầu{" "}
          <GameSelect
            label="Hiện trên đầu"
            value={view?.active ?? ""}
            disabled={busy}
            onValueChange={(value) => void choose(value || null)}
            options={[
              { value: "", label: "Không hiện" },
              ...owned.map((t) => ({ value: t.code, label: t.name })),
            ]}
          />
        </label>
      )}
    </div>
  );
}
