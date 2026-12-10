import { schedulePreparation } from "./preparation-frame";

/** R3F's useMeasure must get its first bounds even before a hidden tab paints. */
export class CanvasResizeObserver implements ResizeObserver {
  private readonly native: ResizeObserver;
  private readonly pending = new Map<Element, () => void>();
  constructor(private readonly callback: ResizeObserverCallback) {
    this.native = new ResizeObserver((entries) => {
      for (const entry of entries) {
        this.pending.get(entry.target)?.();
        this.pending.delete(entry.target);
      }
      callback(entries, this);
    });
  }
  observe(target: Element, options?: ResizeObserverOptions) {
    this.native.observe(target, options);
    this.pending.get(target)?.();
    this.pending.set(target, schedulePreparation(() => {
      this.pending.delete(target);
      // useMeasure ignores entries and reads getBoundingClientRect itself.
      this.callback([], this);
    }));
  }
  unobserve(target: Element) {
    this.pending.get(target)?.();
    this.pending.delete(target);
    this.native.unobserve(target);
  }
  disconnect() {
    for (const cancel of this.pending.values()) cancel();
    this.pending.clear();
    this.native.disconnect();
  }
}
