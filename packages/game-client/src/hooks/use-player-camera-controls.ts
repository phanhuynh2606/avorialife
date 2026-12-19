import { CAR_CAMERA, type VehicleCode } from "@avoria/game-config";
import { Vector3 } from "three/webgpu";
import { useEffect, useRef, type RefObject } from "react";
import CameraControlsImpl from "camera-controls";
import type { GameBridge, WalkView } from "../bridge";
import { citySurfaceHeight } from "../city-surface";
import { CAM, RIDE_VIEW_COUNT } from "../player-camera";
import { driveKey } from "../hanoi/drive-controls";

interface PlayerCameraControlsOptions {
  controls: CameraControlsImpl | null;
  bridge?: GameBridge;
  city: boolean;
  outdoor: boolean;
  riding: boolean;
  carCode?: VehicleCode;
  freeCam: boolean;
  walkView?: WalkView;
  rideView: RefObject<number>;
  cameraReset: RefObject<boolean>;
  cameraSurfaceHeight: RefObject<number>;
  pos: Vector3;
  yaw: RefObject<number>;
}

export function usePlayerCameraControls({
  controls,
  bridge,
  city,
  outdoor,
  riding,
  carCode,
  freeCam,
  walkView,
  rideView,
  cameraReset,
  cameraSurfaceHeight,
  pos,
  yaw,
}: PlayerCameraControlsOptions) {
  useEffect(() => {
    if (!bridge || !walkView || riding || freeCam) return;
    const onKey = (event: KeyboardEvent) => {
      const focus = document.activeElement;
      if (
        event.code !== "KeyV" ||
        event.repeat ||
        (focus instanceof HTMLElement &&
          (focus.isContentEditable ||
            /INPUT|TEXTAREA|SELECT/.test(focus.tagName))) ||
        document.querySelector('[aria-modal="true"]')
      )
        return;
      bridge.emit({
        type: "walkViewChanged",
        walkView: walkView === "close" ? "standard" : "close",
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bridge, walkView, riding, freeCam]);
  useEffect(() => {
    if (controls && walkView && !riding && !freeCam) {
      void controls.dollyTo(
        walkView === "close" ? CAM.closeDistance : CAM.distance,
        true,
      );
    }
  }, [controls, walkView, riding, freeCam]);
  // Khi lái xe ngoài phố: khóa xoay camera bằng chuột/chạm để chase-cam bám cố định sau đuôi xe, xuống xe thì mở lại.
  useEffect(() => {
    if (!controls || !city || !riding || freeCam) return;
    const prevLeft = controls.mouseButtons.left;
    const prevRight = controls.mouseButtons.right;
    const prevTouch = controls.touches.one;
    const prevMin = controls.minDistance;
    const prevMaxPolar = controls.maxPolarAngle;
    controls.mouseButtons.left = CameraControlsImpl.ACTION.NONE;
    controls.mouseButtons.right = CameraControlsImpl.ACTION.NONE;
    controls.touches.one = CameraControlsImpl.ACTION.NONE;
    // góc lái (nhìn từ đầu người lái) cần camera sát hơn giới hạn thường
    controls.minDistance = 0.05;
    // góc thứ nhất nhìn gần ngang mặt đường
    controls.maxPolarAngle = Math.PI / 2;
    // V: đổi góc nhìn khi đang lái
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (
        driveKey(e.code) !== "KeyV" ||
        e.repeat ||
        (el &&
          (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable))
      )
        return;
      rideView.current = (rideView.current + 1) % RIDE_VIEW_COUNT;
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      controls.mouseButtons.left = prevLeft;
      controls.mouseButtons.right = prevRight;
      controls.touches.one = prevTouch;
      controls.minDistance = prevMin;
      controls.maxPolarAngle = prevMaxPolar;
    };
  }, [controls, city, riding, freeCam]);
  // Camera góc nhìn thứ ba (chế độ mặc định): đứng sau lưng, cao hơn đầu, nhìn chếch xuống. Tắt kéo dời (pan) để
  // camera luôn lấy nhân vật làm tâm; kéo chuột trái vẫn xoay quanh, lăn chuột vẫn zoom.
  useEffect(() => {
    if (!controls) return;
    controls.mouseButtons.right = CameraControlsImpl.ACTION.NONE;
    controls.touches.two = CameraControlsImpl.ACTION.TOUCH_DOLLY;
    controls.touches.three = CameraControlsImpl.ACTION.NONE;
    cameraSurfaceHeight.current = city ? citySurfaceHeight(pos.x, pos.z) : 0;
    controls.moveTo(
      pos.x,
      CAM.height + cameraSurfaceHeight.current,
      pos.z,
      false,
    );
    controls.rotateTo(yaw.current + Math.PI, CAM.polar, false);
    controls.dollyTo(
      !riding && !freeCam && walkView === "close" ? CAM.closeDistance : CAM.distance,
      false,
    );
  }, [controls, pos]);
  useEffect(() => {
    if (!outdoor || freeCam) return;
    const off = bridge?.onCommand((command) => {
      if (command.type === "resetCamera") cameraReset.current = true;
    });
    const onKey = (event: KeyboardEvent) => {
      if (
        event.code !== "KeyR" ||
        event.repeat ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      const focus = document.activeElement;
      if (
        focus instanceof HTMLElement &&
        (focus.isContentEditable || focus.matches("input, textarea, select"))
      )
        return;
      cameraReset.current = true;
    };
    window.addEventListener("keydown", onKey);
    return () => {
      off?.();
      window.removeEventListener("keydown", onKey);
      cameraReset.current = false;
    };
  }, [bridge, outdoor, freeCam]);

  const zoom = useRef(1);
  useEffect(() => {
    if (!controls || !city || !riding || freeCam || !carCode) return;
    const key = `avoria:carZoom:${carCode}`;
    const clamp = (value: number) =>
      Math.max(CAR_CAMERA.minZoom, Math.min(CAR_CAMERA.maxZoom, value));
    zoom.current = 1;
    try {
      const saved = Number(sessionStorage.getItem(key));
      if (Number.isFinite(saved) && saved > 0) zoom.current = clamp(saved);
    } catch {
      // Trình duyệt có thể chặn storage.
    }
    const previousMax = controls.maxDistance;
    controls.maxDistance = CAR_CAMERA.maxDistance;
    const eye = new Vector3();
    const target = new Vector3();
    const onControl = () => {
      // Lấy tỉ lệ dolly từ chuột hoặc hai ngón, để chase camera tự nội suy mỗi frame.
      const requested = controls
        .getPosition(eye, true)
        .distanceTo(controls.getTarget(target, true));
      const ratio = requested / controls.distance;
      void controls.dollyTo(controls.distance, false);
      if (rideView.current !== 0 || Math.abs(ratio - 1) < 1e-6) return;
      zoom.current = clamp(zoom.current * ratio);
      try {
        sessionStorage.setItem(key, String(zoom.current));
      } catch {
        // Vẫn zoom được trong lượt lái hiện tại.
      }
    };
    controls.addEventListener("control", onControl);
    return () => {
      controls.removeEventListener("control", onControl);
      controls.maxDistance = previousMax;
    };
  }, [controls, city, riding, freeCam, carCode, rideView]);
  return zoom;
}
