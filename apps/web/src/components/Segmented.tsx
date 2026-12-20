"use client";

interface SegmentedProps<TOption extends string> {
  value: TOption;
  options: readonly TOption[];
  onChange: (v: TOption) => void;
  label: string;
  labels?: Record<TOption, string>;
}

/** Chọn một trong vài lựa chọn ngắn (Segmented Control). */
export function Segmented<TOption extends string>({
  value,
  options,
  onChange,
  label,
  labels,
}: SegmentedProps<TOption>) {
  return (
    <div className="lg-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}>
          {labels?.[o] ?? o}
        </button>
      ))}
    </div>
  );
}
