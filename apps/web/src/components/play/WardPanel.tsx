import { useState } from "react";
import { affinityKey, type PoiDef } from "@avoria/game-config";
import { api, ApiError } from "../../lib/api";
import { pinCityPoi, useCityDiscovery } from "../../lib/city-pin";
import { GamePanel } from "../ui";
import { NPC_NAME } from "../StoryDialog";
import { Icon } from "../icons";
import { TicketShopPanel } from "../TicketShopPanel";
import { JobBoard } from "./JobBoard";

interface WardPanelProps {
  poi: PoiDef;
  level: number;
  onClose(): void;
  onChanged(): Promise<void>;
  onToast(message: string): void;
}

export function WardPanel({
  poi,
  level,
  onClose,
  onChanged,
  onToast,
}: WardPanelProps) {
  const discovery = useCityDiscovery();
  const [busy, setBusy] = useState(false);
  const npc = poi.npc ?? "";
  const story = discovery?.daily.story;
  const current =
    story && story.npc === affinityKey(npc) && story.status !== "LOCKED"
      ? story
      : null;

  const talk = async () => {
    setBusy(true);
    try {
      if (
        current?.status === "ACTIVE" &&
        current.objectives.some(
          (step) => step.event === "npc_talk" && step.progress < step.target,
        )
      ) {
        await api("v1/city/npc/talk", {
          method: "POST",
          body: JSON.stringify({ poiCode: poi.code }),
        });
        await onChanged();
      }
      onClose();
      discovery?.openStory(true);
    } catch (error) {
      onToast(
        error instanceof ApiError
          ? error.message
          : "Chưa nói chuyện được. Thử lại nhé.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <GamePanel title={poi.name} icon={<Icon.quests />} onClose={onClose}>
      <div className="gpn-qlist">
        <div className="gpn-fcard">
          <img src={`/icons/npc/${npc}.webp`} alt="" width={56} height={56} />
          <div className="gpn-finfo">
            <strong>{NPC_NAME[affinityKey(npc)]}</strong>
            <p>
              Chào cháu! Ghé xem hôm nay phường có việc gì cần người phụ nhé.
            </p>
            {current && (
              <button
                type="button"
                className="gpn-btn sm"
                disabled={busy}
                onClick={() => void talk()}
              >
                Mở hội thoại cốt truyện
              </button>
            )}
          </div>
        </div>
        <JobBoard
          title="Phường cần người"
          level={level}
          daily={discovery?.daily ?? null}
          onPin={(target) => {
            pinCityPoi(target);
            onClose();
          }}
        />
        <TicketShopPanel
          cleanStreetOnly
          onChanged={onChanged}
          onToast={onToast}
        />
      </div>
    </GamePanel>
  );
}
