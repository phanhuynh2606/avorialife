import { JobPanel } from "../JobPanel";
import {
  NPCS,
  POIS,
  WARD_CONTACT_NPC,
  npcShiftAt,
  type PoiDef,
} from "@avoria/game-config";
import { cityHour } from "../../lib/city-discovery";
import { pinCityPoi, useCityDiscovery } from "../../lib/city-pin";
import { GamePanel } from "../ui";
import { Icon } from "../icons";
import { TicketShopPanel } from "../TicketShopPanel";
import { JobBoard } from "./JobBoard";

interface WardPanelProps {
  poi: PoiDef;
  level: number;
  rt: Parameters<typeof JobPanel>[0]["rt"];
  onClose(): void;
  onChanged(): Promise<void>;
  onToast(message: string): void;
}

export function WardPanel({
  poi,
  rt,
  level,
  onClose,
  onChanged,
  onToast,
}: WardPanelProps) {
  const discovery = useCityDiscovery();
  const contact = NPCS.find((npc) => npc.code === WARD_CONTACT_NPC);
  const shift = contact && npcShiftAt(contact, discovery?.hour ?? cityHour());
  const contactPoi = POIS.find((entry) => entry.code === shift?.poi);

  return (
    <GamePanel title={poi.name} icon={<Icon.quests />} onClose={onClose}>
      <JobPanel poi={poi.code} level={level} rt={rt} onStarted={onClose} />
      <div className="gpn-qlist">
        <div className="gpn-fcard">
          <img
            src={`/icons/npc/${WARD_CONTACT_NPC}.webp`}
            alt=""
            width={56}
            height={56}
          />
          <div className="gpn-finfo">
            <strong>{contact?.name}</strong>
            <p>
              Chào cháu! Ghé xem hôm nay phường có việc gì cần người phụ nhé.
            </p>
            <p>
              {contactPoi
                ? `Hiện có thể gặp cô ở ${contactPoi.name}.`
                : "Cô đang ngoài giờ làm việc."}
            </p>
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
