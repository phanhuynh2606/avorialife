import type { ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  ENUM_OPTIONS,
  formatFieldLabel,
  formatHumanValue,
} from "../../constants/config-meta";
import type { FieldKind } from "../../lib/config-schema";
import { cn } from "../../lib/utils";
import {
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "../ui";

interface PrimitiveControlProps {
  fieldKey: string;
  value: string | number | boolean | null | undefined;
  editable: boolean;
  onChange: (next: unknown) => void;
  compact?: boolean;
  /** Kiểu theo schema khi ô đang trống (trường tuỳ chọn chưa đặt) */
  kind?: FieldKind;
}

export function PrimitiveControl({
  fieldKey,
  value,
  editable,
  onChange,
  compact = false,
  kind,
}: PrimitiveControlProps) {
  const label = formatFieldLabel(fieldKey);
  if (editable && kind === "literal") {
    return (
      <span className="text-sm text-muted-foreground">
        {formatHumanValue(value, fieldKey)} · Cố định theo quy tắc game
      </span>
    );
  }
  // Trường tuỳ chọn chưa đặt: hiện ô trống đúng kiểu, để trống = dùng mặc định của game
  if (
    editable &&
    value === undefined &&
    (kind === "number" || kind === "string")
  ) {
    return (
      <Input
        aria-label={label}
        type={kind === "number" ? "number" : "text"}
        value=""
        placeholder="Mặc định"
        onChange={(e) =>
          onChange(kind === "number" ? Number(e.target.value) : e.target.value)
        }
        className={cn(
          "font-mono tabular-nums",
          compact ? "h-8 text-xs" : "h-9 text-sm",
        )}
      />
    );
  }
  if (editable && value === undefined && kind === "boolean") {
    return (
      <Switch
        checked={false}
        aria-label={label}
        onCheckedChange={(checked) => onChange(checked)}
      />
    );
  }
  if (!editable) {
    if (typeof value === "boolean") {
      return (
        <Badge
          variant={value ? "default" : "secondary"}
          className={cn(
            "font-medium",
            value
              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
              : "bg-muted text-muted-foreground border-border",
          )}
        >
          {value ? "Đang bật" : "Đang tắt"}
        </Badge>
      );
    }
    return (
      <span
        className={cn(
          "text-sm font-semibold text-foreground [overflow-wrap:anywhere]",
          typeof value === "number" && "font-mono tabular-nums text-primary",
        )}
      >
        {formatHumanValue(value, fieldKey)}
      </span>
    );
  }

  if (typeof value === "boolean") {
    return (
      <div className="flex items-center gap-2.5">
        <Switch
          checked={value}
          aria-label={label}
          onCheckedChange={(checked) => onChange(checked)}
        />
        <span className="text-xs font-medium text-muted-foreground">
          {value ? "Đang bật" : "Đang tắt"}
        </span>
      </div>
    );
  }

  if (typeof value === "number") {
    const isDecimal = !Number.isInteger(value);
    return (
      <Input
        aria-label={label}
        type="number"
        step={isDecimal ? "any" : 1}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          onChange(Number.isFinite(parsed) ? parsed : 0);
        }}
        className={cn(
          "font-mono font-semibold text-primary tabular-nums",
          compact ? "h-8 text-xs" : "h-9 text-sm",
        )}
      />
    );
  }

  if (typeof value === "string") {
    const enumOpts = ENUM_OPTIONS[fieldKey];
    if (enumOpts) {
      return (
        <Select value={value} onValueChange={(next) => onChange(next)}>
          <SelectTrigger
            aria-label={label}
            className={cn(compact ? "h-8 text-xs" : "h-9 text-sm")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {enumOpts.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }
    return (
      <Input
        aria-label={label}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(compact ? "h-8 text-xs" : "h-9 text-sm")}
      />
    );
  }

  return (
    <span className="text-xs text-muted-foreground">
      {formatHumanValue(value, fieldKey)}
    </span>
  );
}

export function PrimitiveArrayControl({
  fieldKey,
  items,
  editable,
  fixed = false,
  onChange,
}: {
  fieldKey: string;
  items: (string | number | boolean | null)[];
  editable: boolean;
  /** Mảng có số phần tử cố định (vd 5 bậc nghề): chỉ sửa, không thêm/xóa */
  fixed?: boolean;
  onChange: (next: unknown[]) => void;
}) {
  if (!editable) {
    if (items.length === 0) {
      return <span className="text-xs text-muted-foreground">Trống</span>;
    }
    return (
      <div className="flex flex-wrap gap-1.5">
        {items.map((item, idx) => (
          <span
            key={idx}
            className="inline-flex min-w-0 items-center [overflow-wrap:anywhere] rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono text-xs text-foreground"
          >
            {formatHumanValue(item, fieldKey)}
          </span>
        ))}
      </div>
    );
  }

  const allStrings = !fixed && items.every((x) => typeof x === "string");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {items.map((item, idx) => (
          <div key={idx} className="flex items-center gap-1">
            <div className="w-28">
              <PrimitiveControl
                fieldKey={fieldKey}
                value={item}
                editable
                compact
                onChange={(nextVal) => {
                  const copy = [...items];
                  copy[idx] = nextVal as string | number | boolean | null;
                  onChange(copy);
                }}
              />
            </div>
            {allStrings && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                aria-label="Xóa mục"
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        ))}
      </div>
      {allStrings && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2.5 text-xs"
          onClick={() => onChange([...items, ""])}
        >
          <Plus className="h-3.5 w-3.5" />
          Thêm mục
        </Button>
      )}
    </div>
  );
}

export const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

// Khung ô đã sửa so với bản Published: viền vàng + nút trả về giá trị đang chạy
export function Changed({
  base,
  value,
  onUndo,
  children,
}: {
  base: unknown;
  value: unknown;
  onUndo: () => void;
  children: ReactNode;
}) {
  const changed = base !== NO_BASE && !same(base, value);
  return (
    <div
      className={cn(
        "flex items-center gap-1",
        changed && "rounded-md ring-2 ring-amber-500/70",
      )}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {changed && (
        <button
          type="button"
          title={`Hoàn tác về ${formatHumanValue(base)}`}
          aria-label="Hoàn tác ô này"
          onClick={onUndo}
          className="shrink-0 px-1 text-xs text-amber-600 hover:text-amber-500"
        >
          ↺
        </button>
      )}
    </div>
  );
}
// Không có bản gốc (dòng mới, trang chỉ xem): không tô
export const NO_BASE = Symbol("no-base");
export function baseAt(base: unknown, key: string | number): unknown {
  if (base === NO_BASE || base === null || typeof base !== "object")
    return NO_BASE;
  if (Array.isArray(base))
    return Number(key) < base.length ? base[Number(key)] : NO_BASE;
  return (base as Record<string, unknown>)[key];
}

export function ConfigGroup({
  section: s,
  collapse,
  initiallyOpen,
  children,
}: {
  section: { label: string; desc: string };
  collapse: boolean;
  initiallyOpen: boolean;
  children: ReactNode;
}) {
  const Group = collapse ? "details" : "section";
  const Heading = collapse ? "summary" : "div";
  return (
    <Group className="space-y-3" open={collapse ? initiallyOpen : undefined}>
      <Heading
        className={cn(
          "border-b border-border pb-2",
          collapse && "cursor-pointer text-primary",
        )}
      >
        <h3 className="inline text-sm font-semibold text-foreground">
          {s.label}
        </h3>
        {s.desc && <p className="text-xs text-muted-foreground">{s.desc}</p>}
      </Heading>
      {children}
    </Group>
  );
}
