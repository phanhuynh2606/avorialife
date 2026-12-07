import { useState } from "react";
import {
  SHIPPER_PLEDGES,
  SHIPPER_REGISTER_DIALOGUE,
} from "@avoria/game-config";

export function ShipperRegistration({
  level,
  unlockLevel,
  hasVehicle,
  feeXu,
  busy,
  onRegister,
  onNavigate,
}: {
  level: number;
  unlockLevel: number;
  hasVehicle: boolean;
  feeXu: number;
  busy: boolean;
  onRegister: () => void;
  onNavigate: () => void;
}) {
  const [pledges, setPledges] = useState<string[]>([]);
  const meetsLevel = level >= unlockLevel;
  const fee = feeXu.toLocaleString("vi-VN");

  return (
    <>
      <h3>Hồ sơ đăng ký nghề</h3>
      <p>Bảng đơn đang khóa. Bạn cần nộp hồ sơ ở Văn phòng Phường.</p>
      {SHIPPER_REGISTER_DIALOGUE.slice(0, 4).map(({ speaker, text }) => (
        <p key={text}>
          <b>{speaker}</b> ·{" "}
          {text.replace("{level}", String(unlockLevel)).replace("{fee}", fee)}
        </p>
      ))}
      <div className="gpn-row-wrap">
        <label className="gpn-check-row">
          <input type="checkbox" checked={meetsLevel} disabled />
          Đạt cấp {unlockLevel}
        </label>
        <label className="gpn-check-row">
          <input type="checkbox" checked={hasVehicle} disabled />
          Có xe
        </label>
      </div>
      <fieldset className="shipper-pledges">
        <legend>Ba cam kết của tài xế</legend>
        {SHIPPER_PLEDGES.map((pledge) => (
          <label className="gpn-check-row" key={pledge}>
            <input
              type="checkbox"
              checked={pledges.includes(pledge)}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                setPledges((current) =>
                  checked
                    ? [...current, pledge]
                    : current.filter((item) => item !== pledge),
                );
              }}
            />
            {pledge}
          </label>
        ))}
      </fieldset>
      <div className="gpn-factions">
        <button
          className="gpn-btn sm"
          type="button"
          disabled={
            busy ||
            !meetsLevel ||
            !hasVehicle ||
            pledges.length !== SHIPPER_PLEDGES.length
          }
          onClick={onRegister}
        >
          Nộp hồ sơ · {fee} Xu
        </button>
        <button className="gpn-btn sm alt" type="button" onClick={onNavigate}>
          Dẫn đường tới Văn phòng Phường
        </button>
      </div>
    </>
  );
}
