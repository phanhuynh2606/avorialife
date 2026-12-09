"use client";

import type { ShipperActive, ShipperIncidentAction } from "@avoria/contracts";
import type { GameBridge } from "@avoria/game-client/bridge";
import { useEffect, useRef, useState } from "react";
import styles from "./ShipperHandoffPanel.module.css";
import { shipperClockNow } from "../../hooks/use-shipper";

export function ShipperIncidentBubble({
  incident,
  clockOffset,
  busy,
  error,
  bridge,
  onAction,
}: {
  incident: NonNullable<ShipperActive["incident"]>;
  clockOffset: number;
  busy: boolean;
  error?: string;
  bridge?: GameBridge;
  onAction: (action: ShipperIncidentAction) => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const [now, setNow] = useState(shipperClockNow);
  const remaining = Math.max(
    0,
    Math.ceil(((incident.readyAt ?? 0) - (now + clockOffset)) / 1000),
  );
  useEffect(() => {
    setNow(shipperClockNow());
    if (
      incident.readyAt == null ||
      incident.readyAt <= shipperClockNow() + clockOffset
    )
      return;
    const timer = setInterval(() => {
      const current = shipperClockNow();
      setNow(current);
      if (current + clockOffset >= (incident.readyAt ?? 0))
        clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [incident.readyAt, clockOffset]);
  useEffect(
    () =>
      bridge?.onEvent((event) => {
        if (event.type !== "shipperHandoffAnchor") return;
        panel.current?.style.setProperty("--handoff-x", `${event.x * 100}%`);
        panel.current?.style.setProperty("--handoff-y", `${event.y * 100}%`);
      }),
    [bridge],
  );
  return (
    <section
      ref={panel}
      className={`${styles.panel} ${bridge ? styles.anchored : ""}`}
      aria-label="Tin nhắn của khách hoặc quán"
    >
      <h3>{incident.title}</h3>
      <p>{incident.line}</p>
      {remaining > 0 && <p>Còn {remaining} giây</p>}
      {incident.actions.map(({ action, label, effect }) => (
        <div key={action}>
          <button
            type="button"
            disabled={busy || remaining > 0}
            onClick={() => onAction(action)}
          >
            {label}
          </button>
          {effect && <p>{effect}</p>}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
