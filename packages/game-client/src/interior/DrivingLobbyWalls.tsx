// Tường Nhà điều hành: vữa có vân và mảng loang, chân tường sẫm dần, thay cho các khối kem phẳng.
// Mười đoạn tường gộp thành một lưới; va chạm vẫn lấy từ game-config.
import { useMemo } from "react";
import { DRIVING_LOBBY_WALLS } from "@avoria/game-config";
import { PlasterMesh, mergeBoxes, plasterBox } from "./plaster-walls";

/** Cao độ tường trong Nhà điều hành: tường bao 4,38 m, vách ngăn giữa hai phòng thi 2,85 m. */
const wallHeight = (y: number) => (y === 125.8 ? 2.85 : 4.38);

export function DrivingLobbyWalls() {
  const geometry = useMemo(
    () =>
      mergeBoxes(
        DRIVING_LOBBY_WALLS.map((wall) => {
          const height = wallHeight(wall.y);
          return plasterBox(wall.w, height, wall.h, wall.x + wall.w / 2, height / 2, wall.y + wall.h / 2);
        }),
      ),
    [],
  );
  return <PlasterMesh geometry={geometry} />;
}
