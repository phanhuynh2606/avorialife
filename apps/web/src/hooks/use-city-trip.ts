import { useCallback, useEffect, useRef, useState } from "react";
import type { PoiDef } from "@avoria/game-config";
import {
  MAX_CITY_STOPS,
  addCityStop,
  loadCityStops,
  reconcileCityStops,
  removeCityStop,
  saveCityStops,
  type NavSnapshot,
} from "../lib/city-stops";

const browserStorage = () =>
  typeof localStorage === "undefined" ? undefined : localStorage;

/**
 * Lộ trình nhiều chặng của Bản đồ: ghim tối đa 3 điểm, dẫn lần lượt từng chặng,
 * lưu ở máy người chơi để lần sau vào phố đi tiếp.
 */
export function useCityTrip({
  inCity,
  target,
  targetCode,
  setTargetCode,
  setRoutedPoi,
  onNotice,
}: {
  inCity: boolean;
  /** Đích đang dẫn: chặng đầu, hoặc đích đặt từ nơi khác khi chưa có ghim. */
  target: PoiDef | null;
  targetCode: string | null;
  setTargetCode: (code: string | null) => void;
  setRoutedPoi: (poi: PoiDef | null) => void;
  onNotice?: (msg: string) => void;
}) {
  const [stops, setStopsState] = useState<PoiDef[]>(() => loadCityStops(browserStorage()));
  // Ghi ref ngay khi đổi ghim để hai lần đổi trong cùng một lượt không đọc trạng thái cũ.
  const stopsRef = useRef(stops);
  const setStops = useCallback((next: PoiDef[]) => {
    stopsRef.current = next;
    setStopsState(next);
  }, []);
  useEffect(() => {
    saveCityStops(browserStorage(), stops);
  }, [stops]);

  const nav = useRef<NavSnapshot | null>(null);
  useEffect(() => {
    const now = { code: targetCode, inCity };
    const action = reconcileCityStops(nav.current, now, stops);
    nav.current = now;
    if (action === "clear") {
      setStops([]);
      if (stops.length > 1) onNotice?.("Đã đổi đích, bỏ lộ trình nhiều chặng");
    } else if (action === "resume") {
      setRoutedPoi(stops[0]!);
      setTargetCode(stops[0]!.code);
      onNotice?.(
        stops.length > 1
          ? `Tiếp tục lộ trình: ${stops.map((stop) => stop.name).join(" → ")}`
          : `Tiếp tục chỉ đường tới ${stops[0]!.name}`,
      );
    }
  }, [inCity, stops, targetCode, setTargetCode, setRoutedPoi, onNotice, setStops]);

  const latest = useRef({ inCity, target });
  useEffect(() => {
    latest.current = { inCity, target };
  });

  /** Đổi ghim; khi `leadChanged` (chặng đầu khác đi) thì chuyển đích sang chặng đầu mới. */
  const apply = useCallback(
    (next: PoiDef[], leadChanged: boolean) => {
      setStops(next);
      // Ở vườn chỉ ghim trước; vào phố thì effect phía trên tự dẫn chặng đầu.
      if (!latest.current.inCity || !leadChanged) return;
      const first = next[0] ?? null;
      setRoutedPoi(first);
      setTargetCode(first?.code ?? null);
    },
    [setStops, setRoutedPoi, setTargetCode],
  );

  const addStop = useCallback(
    (poi: PoiDef) => {
      const stops = stopsRef.current;
      // Chưa có ghim mà đang có đích đặt từ nơi khác thì tính đích ấy là chặng đầu.
      const base = stops.length ? stops : latest.current.target ? [latest.current.target] : [];
      const next = addCityStop(base, poi);
      if (next !== base) apply(next, base.length === 0);
    },
    [apply],
  );

  const removeStop = useCallback(
    (code: string) => {
      const stops = stopsRef.current;
      const next = removeCityStop(stops, code);
      if (next === stops) return;
      // Bỏ chặng đang dẫn thì chuyển đích sang chặng kế; bỏ chặng sau thì giữ nguyên đích.
      apply(next, stops[0]?.code === code);
    },
    [apply],
  );

  /** Đến nơi chặng đầu: bỏ ghim ấy, dẫn tiếp chặng kế và trả về chặng kế (hết chặng trả về undefined). */
  const arrive = useCallback(() => {
    const rest = stopsRef.current.slice(1);
    apply(rest, true);
    return rest[0];
  }, [apply]);

  const cancel = useCallback(() => apply([], true), [apply]);

  /** Chỉ đường tới một điểm: lộ trình mới chỉ gồm chặng này. */
  const routeTo = useCallback((poi: PoiDef) => apply([poi], true), [apply]);

  return {
    stops,
    full: stops.length >= MAX_CITY_STOPS,
    addStop,
    removeStop,
    arrive,
    cancel,
    routeTo,
  };
}
