"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Appearance } from "@avoria/contracts";
import { DEFAULT_APPEARANCE, DEFAULT_OUTFIT } from "@avoria/game-config";
import { AuthShell } from "../../components/AuthShell";
import { api, refreshSession } from "../../lib/api";

const Preview = dynamic(() => import("./Preview"), {
  ssr: false,
  loading: () => <p>Đang tải nhân vật…</p>,
});

export default function CreatePage() {
  const router = useRouter();
  const [appearance, setAppearance] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [busy, setBusy] = useState(false);
  // Thử mẫu Streetwear: chỉ xem trước, chưa lưu (nối lưu preset sau khi màu/động tác ổn)
  const [tryPreset, setTryPreset] = useState(false);
  const [presetColors, setPresetColors] = useState({ top: "#e8e4da", bottom: "#3b4a63", hair: "#2a201c" });
  const [clip, setClip] = useState("idle");
  const [presetId, setPresetId] = useState("male_01");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    refreshSession().then((ok) => {
      if (!ok) router.replace("/login");
    });
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("v1/characters/me/appearance", {
        method: "PATCH",
        body: JSON.stringify(appearance),
      });
      router.replace("/play");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể lưu nhân vật, hãy thử lại.",
      );
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Tạo nhân vật"
      subtitle="Chọn ngoại hình để bắt đầu cuộc sống trong vườn."
      footer={null}
    >
      <Preview appearance={appearance} outfit={DEFAULT_OUTFIT} preset={tryPreset ? { id: presetId, colors: presetColors, clip } : undefined} />
      <label style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <input type="checkbox" checked={tryPreset} onChange={(e) => setTryPreset(e.target.checked)} />
        Thử nhân vật Meshy (bản thử)
      </label>
      {tryPreset && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 8 }}>
          <label className="field">
            Nhân vật{" "}
            <select value={presetId} onChange={(e) => setPresetId(e.target.value)}>
              <option value="male_01">Nam 1 (đổi màu được)</option>
              <option value="male_02">Nam 2</option>
              <option value="female_01">Nữ 1</option>
              <option value="female_02">Nữ 2</option>
            </select>
          </label>
          {(["top", "bottom", "hair"] as const).map((k) => (
            <label key={k} className="field">
              {{ top: "Áo", bottom: "Quần", hair: "Tóc" }[k]}{" "}
              <input type="color" value={presetColors[k]} onChange={(e) => setPresetColors({ ...presetColors, [k]: e.target.value })} />
            </label>
          ))}
          {["idle", "walk", "run", "watering", "digging", "planting", "pick_fruit", "waving", "jumping", "vault", "run_to_walk", "sit"].map((c) => (
            <button key={c} type="button" className={c === clip ? "btn btn-primary" : "btn"} onClick={() => setClip(c)}>
              {c}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={submit}
        style={{ display: "grid", gap: 14, marginTop: 16 }}
      >
        <label className="field">
          Giới tính
          <select
            value={appearance.gender}
            onChange={(e) =>
              setAppearance({
                ...appearance,
                gender: e.target.value === "female" ? "female" : "male",
              })
            }
          >
            <option value="male">Nam</option>
            <option value="female">Nữ</option>
          </select>
        </label>
        <label className="field">
          Màu da{" "}
          <input
            type="color"
            value={appearance.skin}
            onChange={(e) =>
              setAppearance({ ...appearance, skin: e.target.value })
            }
          />
        </label>
        <label className="field">
          Kiểu tóc
          <select
            value={appearance.hair}
            onChange={(e) => {
              const hair = e.target.value;
              if (hair === "short" || hair === "bob" || hair === "long")
                setAppearance({ ...appearance, hair });
            }}
          >
            <option value="short">Ngắn</option>
            <option value="bob">Tóc bob</option>
            <option value="long">Dài</option>
          </select>
        </label>
        <label className="field">
          Màu tóc{" "}
          <input
            type="color"
            value={appearance.hairColor}
            onChange={(e) =>
              setAppearance({ ...appearance, hairColor: e.target.value })
            }
          />
        </label>
        <p>Bộ đồ khởi đầu đã được chọn cho bạn.</p>
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Đang lưu…" : "Bắt đầu"}
        </button>
      </form>
    </AuthShell>
  );
}
