export interface Pose {
  /** Giây, cho chuyển động tự lặp như vỗ cánh. */
  readonly time: number;
  head(bone: string, axis: number): number;
  rotX(bone: string): number;
}
/** Số ô đang chọn, khóa là tên thuộc tính trong Blender. */
export type Slots = (slot: string) => number;

export interface WardrobeRules {
  items: Record<string, Record<string, number>>;
  needs: Record<string, (s: Slots) => boolean>;
  hide: ((s: Slots) => unknown)[];
  dyes: Record<string, Record<string, string>>;
  lift: (s: Slots) => number;
  morphs: Record<
    string,
    Record<string, (p: Pose, s: Slots) => number | boolean>
  >;
}
