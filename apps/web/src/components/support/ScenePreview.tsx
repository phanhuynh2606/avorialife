import type { SupportDiagnostics } from "@avoria/contracts";
import {
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";
import styles from "./support.module.css";

type Point = [number, number];

export function ScenePreview({
  image,
  diagnostics,
  canvas,
  disabled,
  onRemove,
}: {
  image: HTMLCanvasElement;
  diagnostics: SupportDiagnostics;
  canvas: RefObject<HTMLCanvasElement | null>;
  disabled: boolean;
  onRemove: () => void;
}) {
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const active = useRef<Point[] | null>(null);

  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    ctx.strokeStyle = "#ff2626";
    ctx.lineWidth = Math.max(3, image.width / 150);
    ctx.lineCap = ctx.lineJoin = "round";
    for (const stroke of strokes) {
      ctx.beginPath();
      for (const point of stroke) ctx.lineTo(...point);
      ctx.stroke();
    }
  }, [image, canvas, strokes]);

  function draw(event: PointerEvent<HTMLCanvasElement>) {
    const stroke = active.current;
    if (disabled || !event.isPrimary || !stroke) return;
    const target = event.currentTarget;
    const rect = target.getBoundingClientRect();
    const point: Point = [
      ((event.clientX - rect.left) * image.width) / rect.width,
      ((event.clientY - rect.top) * image.height) / rect.height,
    ];
    const ctx = target.getContext("2d")!;
    ctx.beginPath();
    ctx.moveTo(...(stroke.at(-1) ?? point));
    ctx.lineTo(...point);
    ctx.stroke();
    stroke.push(point);
  }

  return (
    <>
      <small>
        Vẽ lên ảnh để khoanh chỗ lỗi. Ảnh và thông tin dưới đây sẽ đi kèm phiếu.
      </small>
      <canvas
        ref={canvas}
        width={image.width}
        height={image.height}
        className={styles.scene}
        aria-label="Khoanh đỏ chỗ lỗi"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0 || disabled) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          active.current = [];
          draw(event);
        }}
        onPointerMove={draw}
        onLostPointerCapture={(event) => {
          if (!event.isPrimary || !active.current) return;
          const stroke = active.current;
          active.current = null;
          setStrokes((previous) => [...previous, stroke]);
        }}
      />
      <div className="gpn-row-wrap">
        <button
          type="button"
          className="gpn-btn sm alt"
          disabled={disabled || !strokes.length}
          onClick={() => setStrokes(strokes.slice(0, -1))}
        >
          Hoàn tác
        </button>
        <button
          type="button"
          className="gpn-btn sm alt"
          disabled={disabled || !strokes.length}
          onClick={() => setStrokes([])}
        >
          Xóa nét
        </button>
        <button
          type="button"
          className="gpn-btn sm alt"
          disabled={disabled}
          onClick={onRemove}
        >
          Bỏ cảnh
        </button>
      </div>
      <details>
        <summary>Thông tin cảnh và thiết bị</summary>
        <pre className={styles.diagnostics}>
          {JSON.stringify(diagnostics, null, 2)}
        </pre>
      </details>
    </>
  );
}
