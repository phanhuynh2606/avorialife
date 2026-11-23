import { useEffect } from "react";

const pending = new Map<unknown, ReturnType<typeof setTimeout>>();

/**
 * Huỷ tài nguyên GPU (hình, vật liệu, texture, pipeline) khi đổi giá trị hoặc gỡ component.
 * Hoãn 1 nhịp: StrictMode (dev) gỡ rồi gắn lại ngay effect — huỷ tức thì sẽ để cảnh vẽ buffer đã huỷ
 * (lỗi WebGPU "used in submit while destroyed"); gắn lại cùng giá trị thì bỏ lệnh huỷ.
 */
export function useDispose<T>(value: T, dispose: (v: T) => void) {
  useEffect(() => {
    const t = pending.get(value);
    if (t) {
      clearTimeout(t);
      pending.delete(value);
    }
    return () => {
      pending.set(
        value,
        setTimeout(() => {
          pending.delete(value);
          dispose(value);
        }, 0),
      );
    };
    // dispose cố định theo chỗ gọi; chỉ theo dõi giá trị
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
}
