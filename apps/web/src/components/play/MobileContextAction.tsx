"use client";

import { useEffect, useState } from "react";
import {
  CONTEXT_ACTION,
  type ContextAction,
  type GameBridge,
} from "@avoria/game-client/bridge";
import type { EmoteCode } from "@avoria/game-config";
import { useSitShortcut } from "../../hooks/use-sit-shortcut";
import { useTouchControls } from "../../hooks/use-touch-controls";
import type { TouchControlMode } from "../../lib/settings";
import {
  GiCar,
  GiGame,
  GiHouse,
  GiPerson,
  GiPlantSeed,
  GiWalk,
  Icon,
  VehIcon,
} from "../icons";
import styles from "./mobile-context-action.module.css";

const ACTIONS = {
  [CONTEXT_ACTION.MOUNT]: { label: "Lên xe", Icon: GiCar },
  [CONTEXT_ACTION.TALK]: { label: "Nói chuyện", Icon: Icon.friends },
  [CONTEXT_ACTION.HARVEST]: {
    label: "Thu hoạch",
    asset: "/icons/care/harvest.webp",
  },
  [CONTEXT_ACTION.TEND]: { label: "Chăm cây", asset: "/icons/care/water.webp" },
  [CONTEXT_ACTION.SOW]: { label: "Gieo hạt", Icon: GiPlantSeed },
  [CONTEXT_ACTION.HOME]: { label: "Nhà & Vườn", Icon: Icon.appHome },
  [CONTEXT_ACTION.ENTER]: { label: "Vào cửa", Icon: GiHouse },
  [CONTEXT_ACTION.LEAVE]: { label: "Ra phố", Icon: GiWalk },
  [CONTEXT_ACTION.SIT]: { label: "Ngồi ghế", Icon: GiPerson },
  [CONTEXT_ACTION.SHOWROOM]: { label: "Xem xe", Icon: VehIcon.key },
  [CONTEXT_ACTION.PLAY]: { label: "Mở bàn", Icon: GiGame },
  [CONTEXT_ACTION.OPEN]: { label: "Tương tác", Icon: Icon.place },
};

interface MobileContextActionProps {
  bridge: GameBridge;
  touchMode: TouchControlMode;
  onEmote?: (code: EmoteCode) => void;
}

export function MobileContextAction({
  bridge,
  touchMode,
  onEmote,
}: MobileContextActionProps) {
  const enabled = useTouchControls(touchMode);
  const [action, setAction] = useState<ContextAction | null>(null);

  useEffect(() => {
    const update = () => {
      const nearby = bridge.readContextAction();
      const next =
        enabled || nearby?.kind === CONTEXT_ACTION.SIT ? nearby : null;
      setAction((previous) =>
        previous?.id === next?.id && previous?.kind === next?.kind
          ? previous
          : next,
      );
    };
    update();
    const timer = setInterval(update, 100);
    const unsubscribe = bridge.onEvent((event) => {
      if (event.type === "sceneLoading" || event.type === "rideControls")
        update();
    });
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [bridge, enabled]);

  useEffect(() => {
    if (!onEmote) return;
    return bridge.onEvent((event) => {
      if (event.type === "requestEmote") onEmote(event.code);
    });
  }, [bridge, onEmote]);

  useSitShortcut(
    action?.kind === CONTEXT_ACTION.SIT
      ? () => bridge.activateContextAction(action)
      : undefined,
  );

  if (!action) return null;
  const presentation = ACTIONS[action.kind];
  return (
    <button
      type="button"
      className={styles.button}
      data-context-action={action.kind}
      aria-keyshortcuts={action.kind === CONTEXT_ACTION.SIT ? "E" : undefined}
      onClick={() => bridge.activateContextAction(action)}
    >
      {"Icon" in presentation ? (
        <presentation.Icon />
      ) : (
        <img src={presentation.asset} alt="" width={26} height={26} />
      )}
      <span>
        {!enabled && <kbd>E </kbd>}
        {presentation.label}
      </span>
    </button>
  );
}
