import { GiCycle, GiFarmer } from "../icons";

export function PlaySessionStatus({
  reconnecting,
  guest,
  onLogin,
}: {
  reconnecting: boolean;
  guest: boolean;
  onLogin: () => void;
}) {
  return (
    <>
      {reconnecting && (
        <div className="guest-bar" role="status">
          <span className="guest-ic" aria-hidden>
            <GiCycle />
          </span>
          <div className="guest-txt">
            <b>Đang kết nối lại máy chủ…</b>
          </div>
        </div>
      )}
      {guest && (
        <div className="guest-bar" role="status">
          <span className="guest-ic" aria-hidden>
            <GiFarmer />
          </span>
          <div className="guest-txt">
            <b>Đang xem vườn mẫu</b>
            <small>
              Đăng nhập để có vườn riêng, gieo trồng và nhận quà tân thủ
            </small>
          </div>
          <button type="button" className="gpn-btn" onClick={onLogin}>
            Đăng nhập để chơi
          </button>
        </div>
      )}
    </>
  );
}
