"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { createGameBridge, FarmPlotView } from "@avoria/game-client/bridge";
import { setCityDiscoveryMarkers } from "@avoria/game-client";
import { affinityKey, FOOD_CONFIG, NPCS, POIS, poiDoorAreas } from "@avoria/game-config";
import type { Profile } from "../components/Hud";
import type { DailyQuestResponse } from "../components/QuestPanel";
import type { IconName } from "../components/icons";
import { storyGuide } from "../components/StoryDialog";
import { unlocksBetween } from "../components/UnlockCard";
import type { FarmState } from "./use-farm";
import { useJobPins } from "./use-job-pins";
import { cityHour, sideQuestPins } from "../lib/city-discovery";
import { clearCityPin, setCityDiscovery } from "../lib/city-pin";

type Bridge = ReturnType<typeof createGameBridge>;
type Highlight = { type: "highlight"; plotIndex?: number; npc?: "sau" | "tin" | "tu" };

type Input = {
  bridge: Bridge;
  profile: Profile | null;
  guest: boolean;
  daily: DailyQuestResponse | null;
  farm: FarmState | null;
  visiting: boolean;
  sceneReady: boolean;
  dialogSceneReady: boolean;
  refreshFarm(): Promise<void>;
};

const safeGet = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const safeSet = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage bị chặn: bỏ qua */ } };
const NPC_SCHEDULE_CHECK_MS = 30_000;

/**
 * Dẫn dắt người chơi: thư/bước tân thủ + mũi tên chỉ ô/NPC, cốt truyện tự mở, thẻ mở khoá khi lên cấp, dấu nhiệm vụ trên bản đồ.
 * Thứ tự ưu tiên: tân thủ > thẻ lên cấp > cốt truyện.
 */
export function useGuidance({ bridge, profile, guest, daily, farm, visiting, sceneReady, dialogSceneReady, refreshFarm }: Input) {
  const tutorial = daily?.tutorial ?? null;
  const story = daily?.story ?? null;
  const sideQuests = useMemo(() => daily?.side ?? [], [daily]);
  const [hour, setHour] = useState(cityHour);
  const sidePins = useMemo(() => sideQuestPins(sideQuests, hour), [sideQuests, hour]);
  const jobs = useJobPins(profile?.level ?? 1, daily);
  const activeTutorial = tutorial?.find((q) => !q.claimed);

  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialIntro, setTutorialIntro] = useState(false);
  const tutorialSeen = useRef("");
  const [cityIntroOpen, setCityIntroOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const storySeen = useRef("");
  const [unlock, setUnlock] = useState<(ReturnType<typeof unlocksBetween> & { level: number; showMinigameIntro: boolean }) | null>(null);
  const [unlockGuide, setUnlockGuide] = useState<IconName | undefined>();

  // Dấu chuyện riêng ưu tiên theo lịch đứng của NPC, cùng dữ liệu với cảnh phố.
  const mapMarks = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of POIS) {
      if (!p.npc) continue;
      const k = affinityKey(p.npc);
      const st = story?.npc === k ? story.status : null;
      if (st === "CLAIMABLE") m[p.code] = "✔";
      else if (st === "AVAILABLE" || st === "ACTIVE") m[p.code] = "★";
    }
    for (const { poi, mark } of sidePins) if (mark) m[poi.code] = mark;
    return m;
  }, [sidePins, story]);

  useEffect(() => {
    const timer = setInterval(() => setHour(cityHour()), NPC_SCHEDULE_CHECK_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setCityDiscovery(profile && daily ? { daily, marks: mapMarks, hour } : null);
  }, [profile, daily, hour, mapMarks]);

  useEffect(() => {
    if (!profile) return;
    const npcs: Record<string, "!" | "?"> = {};
    const venues: { at: { x: number; y: number }; mark: "!" | "?" }[] = [];
    for (const { quest, poi, mark } of sidePins) {
      if (!mark) continue;
      const npc = NPCS.find((n) => affinityKey(n.code) === quest.npc);
      if (npc) npcs[npc.code] = mark;
      else venues.push({ at: poiDoorAreas(poi.code)?.[0]?.entrance ?? poi.at, mark });
    }
    setCityDiscoveryMarkers({
      jobs: jobs.filter((job) => !job.locked && (job.remaining ?? 0) > 0)
        .map(({ poi }) => poiDoorAreas(poi.code)?.[0]?.entrance ?? poi.at),
      npcs,
      venues,
    });
    return () => setCityDiscoveryMarkers(null);
  }, [profile, jobs, sidePins]);

  useEffect(() => () => { clearCityPin(); setCityDiscovery(null); }, []);

  // Tân thủ: chỉ mũi tên vào chỗ cần làm theo bước hiện tại; nhận thưởng xong/không còn bước thì tắt
  const tutCode = activeTutorial && !activeTutorial.claimable && !visiting ? activeTutorial.code : null;
  const tutorialStep = activeTutorial && tutorial ? tutorial.findIndex((q) => q.code === activeTutorial.code) + 1 : 0;
  const tutorialTotal = tutorial?.length ?? 0;
  // Bước 5 (ăn cà rốt): tự phân nhánh gợi ý theo túi & vườn để người chơi biết bấm đâu ngay
  const eatStage = useMemo(() => {
    if (tutCode !== "tut_eat_city") return null;
    const items = farm?.items ?? [];
    const plots = farm?.plots ?? [];
    if (items.some((i) => i.code in FOOD_CONFIG.raw && i.quantity > 0)) return "eat" as const;
    if (plots.some((p) => p.cropKey === "seed_carrot" && p.status === "READY")) return "harvest" as const;
    if (items.some((i) => i.code === "seed_carrot" && i.quantity > 0)) return "plant" as const;
    if (plots.some((p) => p.cropKey === "seed_carrot" && p.status === "GROWING")) return "wait" as const;
    return "buy" as const;
  }, [tutCode, farm]);
  const tutorialHint =
    eatStage === "eat" ? "Mở nút Túi nhấp nháy → bấm Ăn 1 củ Cà Rốt"
    : eatStage === "harvest" ? "Cà Rốt chín rồi! Bấm vào ô có mũi tên để gặt"
    : eatStage === "plant" ? "Bấm ô đất trống (mũi tên vàng) → gieo Hạt Cà Rốt"
    : eatStage === "wait" ? "Chờ Cà Rốt lớn rồi gặt và ăn trong Túi"
    : eatStage === "buy" ? "Bấm Cửa hàng (hoặc gặp Chú Sáu) mua Hạt Cà Rốt"
    : undefined;
  const tutorialHudGuide: IconName | undefined =
    eatStage === "eat" ? "bag"
    : eatStage === "buy" ? "shop"
    : undefined;
  // hết tân thủ thì cốt truyện chỉ dẫn tiếp (không chỉ khi đang thăm vườn người khác)
  const guide = !activeTutorial && !visiting ? storyGuide(story) : {};
  // cảnh 3D dựng lại (ready lần nữa) thì phát lại chỉ dẫn cuối, lệnh cũ gửi lúc chưa có listener đã mất
  const lastHighlight = useRef<Highlight>({ type: "highlight" });
  // cây chín theo thời gian, không có lần tải vườn mới: soát lại mỗi 5 giây để mũi tên kịp chuyển sang ô chín
  const [tutTick, setTutTick] = useState(0);
  useEffect(() => {
    if (tutCode !== "tut_harvest" && eatStage !== "wait") return;
    const id = setInterval(() => setTutTick((n) => n + 1), 5000);
    return () => clearInterval(id);
  }, [tutCode, eatStage]);
  useEffect(() => {
    const plots = farm?.plots ?? [];
    const now = Date.now() + (farm?.offset ?? 0);
    // chỉ ô server đã báo chín (bảng ô mới có nút thu); tới hạn mà chưa READY thì tải lại vườn
    if ((tutCode === "tut_harvest" || eatStage === "wait") && !plots.some((p) => p.status === "READY") && plots.some((p) => p.status === "GROWING" && !!p.harvestDueAt && Date.parse(p.harvestDueAt) <= now))
      void refreshFarm().catch(() => undefined);
    const ready = (p: FarmPlotView) => p.status === "READY";
    const pick =
      tutCode === "tut_plant" ? plots.find((p) => p.status === "EMPTY")
      : tutCode === "tut_care" ? plots.find((p) => p.status === "EMPTY")
      : tutCode === "tut_harvest" ? plots.find(ready)
      : eatStage === "harvest" ? plots.find((p) => p.cropKey === "seed_carrot" && ready(p))
      : eatStage === "plant" ? plots.find((p) => p.status === "EMPTY")
      : undefined;
    lastHighlight.current =
      pick ? { type: "highlight", plotIndex: pick.plotIndex }
      : tutCode === "tut_sell" ? { type: "highlight", npc: "tin" }
      : eatStage === "buy" ? { type: "highlight", npc: "sau" }
      : guide.npc ? { type: "highlight", npc: guide.npc }
      : { type: "highlight" };
    bridge.send(lastHighlight.current);
  }, [bridge, farm, tutCode, eatStage, sceneReady, tutTick, refreshFarm, guide.npc]);

  useEffect(() => {
    if (!dialogSceneReady || !profile || !tutorial || !activeTutorial) return;
    const signature = `${profile.username}:${activeTutorial.code}:${activeTutorial.claimable}`;
    if (tutorialSeen.current === signature) return;
    const first = !tutorial.some((q) => q.claimed || q.progress > 0);
    setTutorialIntro(first && safeGet(`avoria.tutorial.letter.${profile.username}`) !== "1");
    tutorialSeen.current = signature;
    setTutorialOpen(true);
  }, [dialogSceneReady, profile, tutorial, activeTutorial]);

  // Cốt truyện: NPC tự lên tiếng khi có việc mới hoặc việc đã xong, mỗi trạng thái một lần/phiên; nhường tân thủ nói trước
  useEffect(() => {
    if (!dialogSceneReady || !profile || !tutorial || activeTutorial || !story || visiting) return;
    if (story.status !== "AVAILABLE" && story.status !== "CLAIMABLE") return;
    const signature = `${profile.username}:${story.code}:${story.status}`;
    if (storySeen.current === signature) return;
    storySeen.current = signature;
    setStoryOpen(true);
  }, [dialogSceneReady, profile, tutorial, activeTutorial, story, visiting]);

  // Lên cấp: so với cấp đã báo lần trước (lưu trên máy); lần đầu chỉ ghi lại, không báo dồn lịch sử. Đợi tân thủ xong.
  const levelKey = profile ? `avoria.levelSeen.${profile.username}` : "";
  useEffect(() => {
    if (!dialogSceneReady || !profile || guest || unlock) return;
    let seen = NaN;
    try { seen = Number(localStorage.getItem(levelKey) ?? NaN); } catch { /* storage bị chặn thì bỏ qua báo cấp */ return; }
    if (Number.isNaN(seen)) return safeSet(levelKey, String(profile.level));
    if (!tutorial || activeTutorial || seen >= profile.level) return;
    const next = unlocksBetween(seen, profile.level);
    if (next.items.length) setUnlock({ ...next, level: profile.level, showMinigameIntro: false });
    else safeSet(levelKey, String(profile.level));
  }, [dialogSceneReady, profile, guest, tutorial, activeTutorial, unlock, levelKey]);

  const closeUnlock = useCallback(() => {
    if (!unlock) return;
    // Ghi nhận mốc sau khi Cô Hòa nói xong để tải lại giữa hai thẻ vẫn thấy hướng dẫn.
    if (unlock.minigameIntro && !unlock.showMinigameIntro) {
      setUnlock({ ...unlock, showMinigameIntro: true });
      return;
    }
    safeSet(levelKey, String(unlock.level));
    setUnlockGuide(unlock.hud);
    setUnlock(null);
  }, [unlock, levelKey]);

  const markIntroSeen = useCallback(() => {
    if (!profile) return;
    safeSet(`avoria.tutorial.letter.${profile.username}`, "1");
    setTutorialIntro(false);
  }, [profile]);

  // Mở lại bước tân thủ đang làm (không kèm thư mở đầu)
  const reopenTutorial = useCallback(() => {
    setTutorialIntro(false);
    setTutorialOpen(true);
  }, []);

  const triggerCityIntro = useCallback(() => {
    if (!dialogSceneReady || !profile || guest) return;
    if (safeGet(`avoria.cityIntro.${profile.username}`) === "1") return;
    setCityIntroOpen(true);
  }, [dialogSceneReady, profile, guest]);

  const closeCityIntro = useCallback(() => {
    if (profile) safeSet(`avoria.cityIntro.${profile.username}`, "1");
    setCityIntroOpen(false);
  }, [profile]);

  return {
    story, sideQuests, activeTutorial, tutorialStep, tutorialTotal, tutorialHint, tutorialHudGuide,
    guide, mapMarks, lastHighlight,
    tutorialOpen, setTutorialOpen, tutorialIntro, markIntroSeen, reopenTutorial,
    cityIntroOpen, triggerCityIntro, closeCityIntro,
    storyOpen, setStoryOpen,
    unlock, closeUnlock, unlockGuide, setUnlockGuide,
  };
}
