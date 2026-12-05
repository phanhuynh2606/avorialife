"use client";

import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  ENUM_OPTIONS,
  FIELD_HINTS,
  FIELD_SECTIONS,
  formatFieldLabel,
  formatHumanValue,
} from "../../constants/config-meta";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui";
import { cn } from "../../lib/utils";
import {
  childSchema,
  fieldKind,
  objectKeys,
  schemaOf,
  type FieldKind,
} from "../../lib/config-schema";

type Schema = ReturnType<typeof schemaOf>;

interface StructuredConfigProps {
  data: unknown;
  /** Domain config: dựng thêm ô cho trường có trong schema mà bản Published chưa có */
  domain?: string;
  /** Bản Published tương ứng `data`: ô khác bản này được tô màu + có nút hoàn tác */
  base?: unknown;
  editable?: boolean;
  onChange?: (next: unknown) => void;
  title?: string;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isPrimitive(
  v: unknown,
): v is string | number | boolean | null | undefined {
  return v === null || v === undefined || typeof v !== "object";
}

function entryDisplayName(key: string, val: unknown): string {
  if (isPlainObject(val) && typeof val.name === "string" && val.name.trim()) {
    return val.name;
  }
  return formatFieldLabel(key);
}

function isFlatTableArray(arr: unknown[]): arr is Record<string, unknown>[] {
  if (arr.length === 0) return false;
  if (!arr.every(isPlainObject)) return false;
  const keys = Object.keys(arr[0]!);
  if (keys.length === 0 || keys.length > 8) return false;
  return arr.every((row) =>
    Object.values(row).every(
      (v) =>
        isPrimitive(v) ||
        (Array.isArray(v) && v.every((item) => isPrimitive(item))),
    ),
  );
}

interface PrimitiveControlProps {
  fieldKey: string;
  value: string | number | boolean | null | undefined;
  editable: boolean;
  onChange: (next: unknown) => void;
  compact?: boolean;
  /** Kiểu theo schema khi ô đang trống (trường tuỳ chọn chưa đặt) */
  kind?: FieldKind;
}

function PrimitiveControl({
  fieldKey,
  value,
  editable,
  onChange,
  compact = false,
  kind,
}: PrimitiveControlProps) {
  // Trường tuỳ chọn chưa đặt: hiện ô trống đúng kiểu, để trống = dùng mặc định của game
  if (editable && value === undefined && (kind === "number" || kind === "string")) {
    return (
      <Input
        type={kind === "number" ? "number" : "text"}
        value=""
        placeholder="Mặc định"
        onChange={(e) =>
          onChange(kind === "number" ? Number(e.target.value) : e.target.value)
        }
        className={cn(
          "font-mono tabular-nums",
          compact ? "h-8 text-xs min-w-[84px]" : "h-9 text-sm",
        )}
      />
    );
  }
  if (editable && value === undefined && kind === "boolean") {
    return (
      <Switch
        checked={false}
        aria-label={formatFieldLabel(fieldKey)}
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
          "text-sm font-semibold text-foreground break-words",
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
          aria-label={formatFieldLabel(fieldKey)}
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
        type="number"
        step={isDecimal ? "any" : 1}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          onChange(Number.isFinite(parsed) ? parsed : 0);
        }}
        className={cn(
          "font-mono font-semibold text-primary tabular-nums",
          compact ? "h-8 text-xs min-w-[84px]" : "h-9 text-sm",
        )}
      />
    );
  }

  if (typeof value === "string") {
    const enumOpts = ENUM_OPTIONS[fieldKey];
    if (enumOpts) {
      return (
        <Select value={value} onValueChange={(next) => onChange(next)}>
          <SelectTrigger className={cn(compact ? "h-8 text-xs" : "h-9 text-sm")}>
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
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(compact ? "h-8 text-xs min-w-[110px]" : "h-9 text-sm")}
      />
    );
  }

  return (
    <span className="text-xs text-muted-foreground">
      {formatHumanValue(value, fieldKey)}
    </span>
  );
}

function PrimitiveArrayControl({
  fieldKey,
  items,
  editable,
  onChange,
}: {
  fieldKey: string;
  items: (string | number | boolean | null)[];
  editable: boolean;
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
            className="inline-flex items-center rounded-md border border-border bg-muted/60 px-2 py-0.5 font-mono text-xs text-foreground"
          >
            {formatHumanValue(item, fieldKey)}
          </span>
        ))}
      </div>
    );
  }

  const allStrings = items.every((x) => typeof x === "string");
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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Khung ô đã sửa so với bản Published: viền vàng + nút trả về giá trị đang chạy
function Changed({
  base,
  value,
  onUndo,
  children,
}: {
  base: unknown;
  value: unknown;
  onUndo: () => void;
  children: React.ReactNode;
}) {
  if (base === NO_BASE || same(base, value)) return <>{children}</>;
  return (
    <div className="flex items-center gap-1 rounded-md ring-2 ring-amber-500/70">
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        title={`Hoàn tác về ${formatHumanValue(base)}`}
        aria-label="Hoàn tác ô này"
        onClick={onUndo}
        className="shrink-0 px-1 text-xs text-amber-600 hover:text-amber-500"
      >
        ↺
      </button>
    </div>
  );
}
// Không có bản gốc (dòng mới, trang chỉ xem): không tô
const NO_BASE = Symbol("no-base");
function baseAt(base: unknown, key: string | number): unknown {
  if (base === NO_BASE || base === null || typeof base !== "object") return NO_BASE;
  if (Array.isArray(base)) return Number(key) < base.length ? base[Number(key)] : NO_BASE;
  return (base as Record<string, unknown>)[key];
}

const PINNED = ["name", "code"];
const PIN_WIDTH = 140;
const stickyLeft = (pinned: string[], col: string) =>
  pinned.includes(col)
    ? { left: 40 + pinned.indexOf(col) * PIN_WIDTH, minWidth: PIN_WIDTH }
    : undefined;

function TableArraySection({
  sectionKey,
  rows,
  editable,
  onChange,
  schema,
  base = NO_BASE,
}: {
  sectionKey: string;
  rows: Record<string, unknown>[];
  editable: boolean;
  onChange: (next: Record<string, unknown>[]) => void;
  schema?: Schema;
  base?: unknown;
}) {
  // Cột = trường trong dữ liệu + trường schema (vd. rewardXp tuỳ chọn) để dòng nào cũng sửa được
  const rowSchema = childSchema(schema, "0");
  const columns = Array.from(
    new Set([
      ...rows.flatMap((row) => Object.keys(row)),
      ...(editable ? objectKeys(rowSchema) : []).filter(
        (k) => fieldKind(childSchema(rowSchema, k)) !== "other",
      ),
    ]),
  ).sort((a, b) => PINNED.indexOf(b) - PINNED.indexOf(a));
  // Cột mã/tên lên đầu và ghim trái để cuộn ngang vẫn biết đang sửa dòng nào
  const pinned = columns.filter((c) => PINNED.includes(c));

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border py-3.5">
        <CardTitle className="text-sm font-semibold">
          {formatFieldLabel(sectionKey)}
        </CardTitle>
        <Badge variant="secondary" className="font-mono text-[11px] tabular-nums">
          {rows.length} dòng
        </Badge>
      </CardHeader>
      <div className="overflow-x-auto">
        <Table className="text-[13px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 text-center">#</TableHead>
              {columns.map((col) => (
                <TableHead
                  key={col}
                  className={cn(
                    "whitespace-nowrap",
                    pinned.includes(col) && "sticky z-10 bg-muted",
                  )}
                  style={stickyLeft(pinned, col)}
                >
                  {formatFieldLabel(col)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, rowIndex) => (
              <TableRow key={rowIndex}>
                <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                  {rowIndex + 1}
                </TableCell>
                {columns.map((col) => {
                  const cellVal = row[col];
                  const updateCell = (nextCell: unknown) => {
                    const nextRows = rows.map((r, i) =>
                      i === rowIndex ? { ...r, [col]: nextCell } : r,
                    );
                    onChange(nextRows);
                  };
                  const kind = fieldKind(childSchema(rowSchema, col));
                  const cellBase = baseAt(baseAt(base, rowIndex), col);
                  return (
                    <TableCell
                      key={col}
                      className={cn(
                        "align-middle",
                        pinned.includes(col) && "sticky z-10 bg-card",
                      )}
                      style={stickyLeft(pinned, col)}
                    >
                      <Changed base={cellBase} value={cellVal} onUndo={() => updateCell(cellBase)}>
                      {Array.isArray(cellVal) ? (
                        <PrimitiveArrayControl
                          fieldKey={col}
                          items={cellVal as (string | number | boolean | null)[]}
                          editable={editable}
                          onChange={updateCell}
                        />
                      ) : (
                        <PrimitiveControl
                          fieldKey={col}
                          value={
                            cellVal as
                              | string
                              | number
                              | boolean
                              | null
                              | undefined
                          }
                          editable={editable}
                          compact
                          kind={kind}
                          onChange={updateCell}
                        />
                      )}
                      </Changed>
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

function RecordDictionarySection({
  sectionKey,
  record,
  editable,
  onChange,
  depth,
}: {
  sectionKey: string;
  record: Record<string, unknown>;
  editable: boolean;
  onChange: (next: Record<string, unknown>) => void;
  depth: number;
}) {
  const keys = Object.keys(record);
  const [selectedKey, setSelectedKey] = useState<string>(keys[0] ?? "");
  const activeKey = keys.includes(selectedKey) ? selectedKey : (keys[0] ?? "");

  if (keys.length === 0) {
    return (
      <Card>
        <CardHeader className="py-3.5 border-b border-border">
          <CardTitle className="text-sm">{formatFieldLabel(sectionKey)}</CardTitle>
        </CardHeader>
        <CardContent className="p-4 text-xs text-muted-foreground">
          Chưa có mục nào trong danh sách.
        </CardContent>
      </Card>
    );
  }

  // Nếu từ điển có ≥ 3 mục lồng nhau: dùng bộ chọn thẻ gọn gàng bên trên + nội dung bên dưới
  const useSelector = keys.length >= 3 && depth <= 2;

  if (useSelector) {
    const activeValue = record[activeKey];
    return (
      <Card>
        <CardHeader className="border-b border-border py-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold">
              {formatFieldLabel(sectionKey)}
            </CardTitle>
            <Badge variant="secondary" className="font-mono text-[11px]">
              {keys.length} mục
            </Badge>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {keys.map((k) => {
              const isSelected = k === activeKey;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSelectedKey(k)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                    isSelected
                      ? "border-primary bg-primary/12 text-primary font-semibold"
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span>{entryDisplayName(k, record[k])}</span>
                </button>
              );
            })}
          </div>
        </CardHeader>
        <CardContent className="p-4">
          <ObjectNode
            data={activeValue as Record<string, unknown>}
            editable={editable}
            depth={depth + 1}
            onChange={(nextVal) => onChange({ ...record, [activeKey]: nextVal })}
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="border-b border-border py-3.5">
        <CardTitle className="text-sm font-semibold">
          {formatFieldLabel(sectionKey)}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 space-y-4">
        {keys.map((k) => (
          <div
            key={k}
            className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
              <span className="text-xs font-bold text-foreground">
                {entryDisplayName(k, record[k])}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {k}
              </span>
            </div>
            <ObjectNode
              data={record[k] as Record<string, unknown>}
              editable={editable}
              depth={depth + 1}
              onChange={(nextVal) => onChange({ ...record, [k]: nextVal })}
            />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function ObjectNode({
  data,
  editable,
  onChange,
  depth = 0,
  schema,
  base = NO_BASE,
  only,
}: {
  data: Record<string, unknown>;
  editable: boolean;
  onChange: (next: Record<string, unknown>) => void;
  depth?: number;
  schema?: Schema;
  base?: unknown;
  /** Chỉ hiện các key này (một khối của trang); onChange vẫn trả đủ object */
  only?: (key: string) => boolean;
}) {
  // Trường lá có trong schema nhưng chưa có trong dữ liệu vẫn hiện ô nhập (trống = mặc định)
  const missing = editable
    ? objectKeys(schema).filter(
        (k) => !(k in data) && fieldKind(childSchema(schema, k)) !== "other",
      )
    : [];
  const entries = [
    ...Object.entries(data),
    ...missing.map((k) => [k, undefined] as [string, unknown]),
  ].filter(([k]) => !only || only(k));
  const primitiveEntries = entries.filter(
    ([, val]) =>
      isPrimitive(val) ||
      (Array.isArray(val) && val.every((item) => isPrimitive(item))),
  );
  const complexEntries = entries.filter(
    ([key]) => !primitiveEntries.some(([pk]) => pk === key),
  );

  return (
    <div className="space-y-4">
      {primitiveEntries.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {primitiveEntries.map(([key, val]) => (
            <div
              key={key}
              className="rounded-xl border border-border/75 bg-muted/30 p-3.5 space-y-1.5"
            >
              <Label className="block text-xs text-muted-foreground leading-snug">
                {formatFieldLabel(key)}
              </Label>
              {FIELD_HINTS[key] && (
                <p className="text-[11px] text-muted-foreground/80 leading-snug">
                  {FIELD_HINTS[key]}
                </p>
              )}
              <Changed
                base={baseAt(base, key)}
                value={val}
                onUndo={() => onChange({ ...data, [key]: baseAt(base, key) })}
              >
              {Array.isArray(val) ? (
                <PrimitiveArrayControl
                  fieldKey={key}
                  items={val as (string | number | boolean | null)[]}
                  editable={editable}
                  onChange={(nextArr) => onChange({ ...data, [key]: nextArr })}
                />
              ) : (
                <PrimitiveControl
                  fieldKey={key}
                  value={val as string | number | boolean | null | undefined}
                  editable={editable}
                  kind={fieldKind(childSchema(schema, key))}
                  onChange={(nextVal) => onChange({ ...data, [key]: nextVal })}
                />
              )}
              </Changed>
            </div>
          ))}
        </div>
      )}

      {complexEntries.map(([key, val]) => {
        if (Array.isArray(val)) {
          if (isFlatTableArray(val)) {
            return (
              <TableArraySection
                key={key}
                sectionKey={key}
                rows={val}
                editable={editable}
                schema={childSchema(schema, key)}
                base={baseAt(base, key)}
                onChange={(nextRows) => onChange({ ...data, [key]: nextRows })}
              />
            );
          }
          // Mảng chứa object lồng nhau (như story, quests, milestones...)
          return (
            <Card key={key}>
              <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border py-3.5">
                <CardTitle className="text-sm font-semibold">
                  {formatFieldLabel(key)}
                </CardTitle>
                <Badge variant="secondary" className="font-mono text-[11px]">
                  {val.length} mục
                </Badge>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                {val.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Danh sách trống.</p>
                ) : (
                  val.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between border-b border-border/60 pb-2 text-xs font-semibold text-foreground">
                        <span>
                          #{idx + 1} · {entryDisplayName(String(idx), item)}
                        </span>
                      </div>
                      {isPlainObject(item) ? (
                        <ObjectNode
                          data={item}
                          editable={editable}
                          depth={depth + 1}
                          schema={childSchema(childSchema(schema, key), "0")}
                          base={baseAt(baseAt(base, key), idx)}
                          onChange={(nextItem) => {
                            const copy = [...val];
                            copy[idx] = nextItem;
                            onChange({ ...data, [key]: copy });
                          }}
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {formatHumanValue(item)}
                        </span>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          );
        }

        if (isPlainObject(val)) {
          const childValues = Object.values(val);
          const isDictionaryOfObjects =
            childValues.length > 0 && childValues.every(isPlainObject);

          if (isDictionaryOfObjects) {
            return (
              <RecordDictionarySection
                key={key}
                sectionKey={key}
                record={val}
                editable={editable}
                depth={depth + 1}
                onChange={(nextRec) => onChange({ ...data, [key]: nextRec })}
              />
            );
          }

          return (
            <Card key={key}>
              <CardHeader className="border-b border-border py-3.5">
                <CardTitle className="text-sm font-semibold">
                  {formatFieldLabel(key)}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <ObjectNode
                  data={val}
                  editable={editable}
                  depth={depth + 1}
                  schema={childSchema(schema, key)}
                  base={baseAt(base, key)}
                  onChange={(nextObj) => onChange({ ...data, [key]: nextObj })}
                />
              </CardContent>
            </Card>
          );
        }

        return null;
      })}
    </div>
  );
}

export function StructuredConfig({
  data,
  domain,
  base = NO_BASE,
  editable = false,
  onChange,
  title,
}: StructuredConfigProps) {
  if (data === undefined || data === null) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          Chưa có dữ liệu cấu hình từ máy chủ cho phân hệ này.
        </CardContent>
      </Card>
    );
  }

  if (!isPlainObject(data)) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-foreground">
          {formatHumanValue(data)}
        </CardContent>
      </Card>
    );
  }

  const node = (only?: (key: string) => boolean) => (
    <ObjectNode
      data={data}
      editable={editable}
      schema={domain ? schemaOf(domain) : undefined}
      base={editable ? base : NO_BASE}
      only={only}
      onChange={(next) => onChange?.(next)}
    />
  );
  const sections = domain
    ? FIELD_SECTIONS[domain as keyof typeof FIELD_SECTIONS]
    : undefined;
  const grouped = new Set(sections?.flatMap((s) => s.keys));
  const allKeys = new Set([...Object.keys(data), ...objectKeys(domain ? schemaOf(domain) : undefined)]);
  const rest = [...allKeys].filter((k) => !grouped.has(k));
  const content = !sections ? (
    node()
  ) : (
    <div className="space-y-6">
      {[
        ...sections,
        ...(rest.length ? [{ label: "Khác", desc: undefined, keys: rest }] : []),
      ].map((s) => (
        <section key={s.label} className="space-y-3">
          <div className="border-b border-border pb-1.5">
            <h3 className="text-sm font-semibold text-foreground">{s.label}</h3>
            {s.desc && (
              <p className="text-xs text-muted-foreground">{s.desc}</p>
            )}
          </div>
          {node((k) => s.keys.includes(k))}
        </section>
      ))}
    </div>
  );

  if (!title) return content;

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {content}
    </div>
  );
}
