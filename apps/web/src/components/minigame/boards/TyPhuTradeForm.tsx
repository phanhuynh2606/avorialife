"use client";

import { useState } from "react";
import { GameSelect } from "../../GameSelect";

interface Side { cash: number; tiles: number[]; jailCards: number }
type Props = {
  mySeat: number;
  players: { cash: number; jailCards: string[]; bankrupt: boolean }[];
  tiles: { owner: number | null; houses: number }[];
  label(i: number): string;
  onSend(to: number, give: Side, get: Side): void;
  onClose(): void;
};

const EMPTY: Side = { cash: 0, tiles: [], jailCards: 0 };

/** Form đề nghị giao dịch: chỉ liệt kê đất không có nhà (luật cấm đổi đất đang có nhà). */
export function TyPhuTradeForm({ mySeat, players, tiles, label, onSend, onClose }: Props) {
  const others = players.map((p, k) => (k !== mySeat && !p.bankrupt ? k : -1)).filter((k) => k >= 0);
  const [to, setTo] = useState(others[0] ?? -1);
  const [give, setGive] = useState<Side>(EMPTY);
  const [get, setGet] = useState<Side>(EMPTY);
  if (to < 0) return null;

  const tradable = (seat: number) => tiles.map((t, i) => (t.owner === seat && t.houses === 0 ? i : -1)).filter((i) => i >= 0);
  const toggle = (side: Side, set: (s: Side) => void, i: number) =>
    set({ ...side, tiles: side.tiles.includes(i) ? side.tiles.filter((x) => x !== i) : [...side.tiles, i] });

  const column = (title: string, seat: number, side: Side, set: (s: Side) => void) => (
    <fieldset className="tp-trade-side">
      <legend>{title}</legend>
      {tradable(seat).map((i) => (
        <label key={i}>
          <input type="checkbox" checked={side.tiles.includes(i)} onChange={() => toggle(side, set, i)} /> {label(i)}
        </label>
      ))}
      <label>
        Tiền{" "}
        <input
          type="number"
          min={0}
          max={players[seat]!.cash}
          value={side.cash}
          onChange={(e) => set({ ...side, cash: Math.max(0, Math.min(players[seat]!.cash, Number(e.target.value) || 0)) })}
        />
      </label>
      {players[seat]!.jailCards.length > 0 && (
        <label>
          Thẻ ra tù{" "}
          <GameSelect
            label="Thẻ ra tù"
            value={side.jailCards}
            onValueChange={(jailCards) => set({ ...side, jailCards })}
            options={Array.from({ length: players[seat]!.jailCards.length + 1 }, (_, k) => ({ value: k, label: String(k) }))}
          />
        </label>
      )}
    </fieldset>
  );

  return (
    <div className="mg-card tp-trade">
      <label>
        Đề nghị với{" "}
        <GameSelect
          label="Đề nghị với"
          value={to}
          onValueChange={(value) => {
            setTo(value);
            setGet(EMPTY);
          }}
          options={others.map((k) => ({ value: k, label: `Ghế ${k + 1}` }))}
        />
      </label>
      <div className="tp-trade-cols">
        {column("Bạn đưa", mySeat, give, setGive)}
        {column(`Ghế ${to + 1} đưa`, to, get, setGet)}
      </div>
      <div className="mg-actions">
        <button className="gpn-btn" type="button" onClick={() => onSend(to, give, get)}>Gửi đề nghị</button>
        <button className="gpn-btn" type="button" onClick={onClose}>Huỷ</button>
      </div>
    </div>
  );
}
