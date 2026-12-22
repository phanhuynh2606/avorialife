"use client";

import { Fragment, useState } from "react";
import { MAX_REFERRAL_MILESTONES } from "@avoria/game-config";
import {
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
  Label,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui";
import { cn } from "../../lib/utils";
import type { ConfigDomain } from "../../lib/admin-mock-data";
import type { FieldSection } from "../../constants/config-field-sections";
import {
  childSchema,
  emptyComposite,
  fieldKind,
  objectKeys,
  schemaOf,
  exactLength,
} from "../../lib/config-schema";

import {
  baseAt,
  Changed,
  ConfigGroup,
  NO_BASE,
  PrimitiveArrayControl,
  PrimitiveControl,
  same,
} from "./ConfigFieldControls";

type Schema = ReturnType<typeof schemaOf>;

interface StructuredConfigProps {
  data: unknown;
  /** Domain config: dựng thêm ô cho trường có trong schema mà bản Published chưa có */
  domain?: ConfigDomain;
  entryKey?: string;
  sections?: readonly FieldSection[];
  fields?: readonly string[];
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
  return arr.every((row) =>
    Object.values(row).every(
      (v) =>
        isPrimitive(v) ||
        (Array.isArray(v) && v.every((item) => isPrimitive(item))),
    ),
  );
}

const PRIMARY_COLUMNS = ["code", "id", "name", "title"];

function TableArraySection({
  sectionKey,
  rows,
  editable,
  onChange,
  schema,
  base = NO_BASE,
  resizeMilestones = false,
}: {
  sectionKey: string;
  rows: Record<string, unknown>[];
  editable: boolean;
  onChange: (next: Record<string, unknown>[]) => void;
  schema?: Schema;
  base?: unknown;
  resizeMilestones?: boolean;
}) {
  const [expandedRow, setExpandedRow] = useState<number>();
  const rowSchema = childSchema(schema, "0");
  // Ưu tiên Mã/Tên, kể cả khi bản Published thiếu trường tùy chọn trong schema.
  const columns = [
    ...new Set([
      ...rows.flatMap((row) => Object.keys(row)),
      ...(editable ? objectKeys(rowSchema) : []).filter(
        (key) => fieldKind(childSchema(rowSchema, key)) !== "other",
      ),
    ]),
  ];
  const main = [
    ...PRIMARY_COLUMNS.filter((key) => columns.includes(key)),
    ...columns.filter(
      (key) =>
        !PRIMARY_COLUMNS.includes(key) &&
        rows.every((row) => !Array.isArray(row[key])),
    ),
  ].slice(0, 3);
  const extra = columns.filter((key) => !main.includes(key));
  const lastRow = rows.at(-1);

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border py-3.5">
        <CardTitle className="text-sm font-semibold">
          {formatFieldLabel(sectionKey)}
        </CardTitle>
        {resizeMilestones && lastRow ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={rows.length >= MAX_REFERRAL_MILESTONES}
            onClick={() => onChange([...rows, { ...lastRow }])}
          >
            Thêm mốc
          </Button>
        ) : (
          <Badge
            variant="secondary"
            className="shrink-0 font-mono text-[11px] tabular-nums"
          >
            {rows.length} dòng
          </Badge>
        )}
      </CardHeader>
      <Table className="table-fixed text-[13px] [overflow-wrap:anywhere]">
        <TableHeader>
          <TableRow>
            {main.map((key) => (
              <TableHead
                key={key}
                scope="col"
                className="px-2 py-2 normal-case tracking-normal"
              >
                {formatFieldLabel(key)}
                <FieldHint fieldKey={key} />
              </TableHead>
            ))}
            {extra.length > 0 && (
              <TableHead scope="col" className="w-[5.75rem] px-2">
                Chi tiết
              </TableHead>
            )}
            {resizeMilestones && (
              <TableHead scope="col" className="w-16 px-2">
                Xóa
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, rowIndex) => {
            const rowBase = baseAt(base, rowIndex);
            const expanded = expandedRow === rowIndex;
            const hiddenChanges =
              editable &&
              extra.some((key) => {
                const published = baseAt(rowBase, key);
                return published !== NO_BASE && !same(published, row[key]);
              });
            const renderCell = (key: string, compact: boolean) => {
              const value = row[key];
              const published = baseAt(rowBase, key);
              const update = (nextValue: unknown) =>
                onChange(
                  rows.map((item, i) =>
                    i === rowIndex ? { ...item, [key]: nextValue } : item,
                  ),
                );
              return (
                <Changed
                  base={published}
                  value={value}
                  onUndo={() => update(published)}
                >
                  {Array.isArray(value) ? (
                    <PrimitiveArrayControl
                      fieldKey={key}
                      items={value}
                      editable={editable}
                      onChange={update}
                    />
                  ) : isPrimitive(value) ? (
                    <PrimitiveControl
                      fieldKey={key}
                      value={value}
                      kind={fieldKind(childSchema(rowSchema, key))}
                      editable={editable}
                      compact={compact}
                      onChange={update}
                    />
                  ) : null}
                </Changed>
              );
            };
            return (
              <Fragment key={rowIndex}>
                <TableRow>
                  {main.map((key) => (
                    <TableCell key={key} className="px-2 py-2">
                      {renderCell(key, true)}
                    </TableCell>
                  ))}
                  {extra.length > 0 && (
                    <TableCell className="px-2 py-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-expanded={expanded}
                        aria-label={`${expanded ? "Thu gọn" : "Mở chi tiết"} dòng ${rowIndex + 1}`}
                        className={cn(
                          "h-8 w-full px-1 text-xs",
                          hiddenChanges && "border-amber-500",
                        )}
                        onClick={() =>
                          setExpandedRow(expanded ? undefined : rowIndex)
                        }
                      >
                        {expanded ? "Thu gọn" : "Mở"}
                      </Button>
                      {hiddenChanges && (
                        <p className="mt-1 text-xs text-amber-600">Đã sửa</p>
                      )}
                    </TableCell>
                  )}
                  {resizeMilestones && (
                    <TableCell className="px-2 py-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={rows.length <= 1}
                        aria-label={`Xóa mốc ${rowIndex + 1}`}
                        onClick={() =>
                          onChange(rows.filter((_, i) => i !== rowIndex))
                        }
                      >
                        Xóa
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
                {expanded && extra.length > 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={main.length + 1}
                      className="bg-muted/30 px-3"
                    >
                      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
                        {extra.map((key) => (
                          <div key={key} className="min-w-0 space-y-1">
                            <Label className="block text-xs">
                              {formatFieldLabel(key)}
                            </Label>
                            <FieldHint fieldKey={key} />
                            {renderCell(key, false)}
                          </div>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

function FieldHint({ fieldKey }: { fieldKey: string }) {
  const hint = FIELD_HINTS[fieldKey];
  return hint ? (
    <p className="text-[11px] font-normal leading-snug text-muted-foreground">
      {hint}
    </p>
  ) : null;
}

function RecordDictionarySection({
  sectionKey,
  record,
  editable,
  onChange,
  depth,
  schema,
  base,
}: {
  sectionKey: string;
  record: Record<string, unknown>;
  editable: boolean;
  onChange: (next: Record<string, unknown>) => void;
  depth: number;
  schema?: Schema;
  base?: unknown;
}) {
  const keys = Object.keys(record).filter((key) => isPlainObject(record[key]));
  const [selectedKey, setSelectedKey] = useState<string>(keys[0] ?? "");
  const activeKey = keys.includes(selectedKey) ? selectedKey : (keys[0] ?? "");

  if (keys.length === 0) {
    return (
      <Card>
        <CardHeader className="py-3.5 border-b border-border">
          <CardTitle className="text-sm">
            {formatFieldLabel(sectionKey)}
          </CardTitle>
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
            schema={childSchema(schema, activeKey)}
            base={baseAt(base, activeKey)}
            onChange={(nextVal) =>
              onChange({ ...record, [activeKey]: nextVal })
            }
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
              schema={childSchema(schema, k)}
              base={baseAt(base, k)}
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
  parentKey,
  editReferralMilestones = false,
}: {
  data: Record<string, unknown>;
  editable: boolean;
  onChange: (next: Record<string, unknown>) => void;
  depth?: number;
  schema?: Schema;
  base?: unknown;
  /** Chỉ hiện các key này (một khối của trang); onChange vẫn trả đủ object */
  only?: (key: string) => boolean;
  parentKey?: string;
  editReferralMilestones?: boolean;
}) {
  // Chỉ tạo object/mảng thiếu khi Admin chọn thêm, để bản nháp rỗng vẫn giữ số mặc định.
  const missing = editable
    ? objectKeys(schema).filter((key) => {
        const field = childSchema(schema, key);
        return (
          !(key in data) &&
          (fieldKind(field) !== "other" || emptyComposite(field) !== undefined)
        );
      })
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
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      {primitiveEntries.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
          {primitiveEntries.map(([key, val]) => (
            <div
              key={key}
              className="min-w-0 rounded-xl border border-border/75 bg-muted/30 p-3.5 space-y-1.5"
            >
              <Label className="block text-xs text-muted-foreground leading-snug">
                {parentKey === "stovesByHouseTier"
                  ? `Bậc nhà ${key}`
                  : formatFieldLabel(key)}
              </Label>
              <FieldHint fieldKey={key} />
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
                    fixed={exactLength(childSchema(schema, key)) !== undefined}
                    onChange={(nextArr) =>
                      onChange({ ...data, [key]: nextArr })
                    }
                  />
                ) : val === undefined &&
                  emptyComposite(childSchema(schema, key)) !== undefined ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onChange({
                        ...data,
                        [key]: emptyComposite(childSchema(schema, key)),
                      })
                    }
                  >
                    Thêm {formatFieldLabel(key).toLowerCase()}
                  </Button>
                ) : (
                  <PrimitiveControl
                    fieldKey={key}
                    value={val as string | number | boolean | null | undefined}
                    editable={editable}
                    kind={fieldKind(childSchema(schema, key))}
                    onChange={(nextVal) =>
                      onChange({ ...data, [key]: nextVal })
                    }
                  />
                )}
              </Changed>
            </div>
          ))}
        </div>
      )}

      {editable &&
        entries.map(([key, value]) =>
          value !== undefined &&
          baseAt(base, key) === undefined &&
          emptyComposite(childSchema(schema, key)) !== undefined ? (
            <Button
              key={key}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange({ ...data, [key]: undefined })}
            >
              Bỏ phần vừa thêm: {formatFieldLabel(key)}
            </Button>
          ) : null,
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
                resizeMilestones={
                  editable && editReferralMilestones && key === "milestones"
                }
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
                  <p className="text-xs text-muted-foreground">
                    Danh sách trống.
                  </p>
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
                schema={childSchema(schema, key)}
                base={baseAt(base, key)}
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
                  parentKey={key}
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
  entryKey,
  sections = domain && !entryKey ? FIELD_SECTIONS[domain] : undefined,
  fields,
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

  const domainSchema = domain ? schemaOf(domain) : undefined;
  const schema = entryKey ? childSchema(domainSchema, entryKey) : domainSchema;
  const node = (only?: (key: string) => boolean, canEdit = editable) => (
    <ObjectNode
      data={data}
      editable={canEdit}
      schema={schema}
      base={editable ? base : NO_BASE}
      only={only}
      editReferralMilestones={domain === "referral"}
      onChange={(next) => onChange?.(next)}
    />
  );
  const grouped = new Set(sections?.flatMap((section) => section.keys ?? []));
  const available = new Set(
    [...Object.keys(data), ...objectKeys(schema)].filter(
      (key) => !fields || fields.includes(key),
    ),
  );
  const rest = sections?.some((section) => section.keys === null)
    ? []
    : [...available].filter((key) => !grouped.has(key));
  const collapse =
    editable &&
    (domain === "jobs" || domain === "quest" || domain === "shipper");
  const content = !sections ? (
    node(fields ? (key) => available.has(key) : undefined)
  ) : (
    <div className="space-y-6">
      {[
        ...sections,
        ...(rest.length
          ? [
              {
                label: "Trường chưa có nhóm",
                desc: "",
                keys: rest,
                readOnly: false,
              },
            ]
          : []),
      ].map((s, index) => (
        <ConfigGroup
          key={s.label}
          section={s}
          collapse={collapse}
          initiallyOpen={
            domain === "shipper" ? !!s.keys?.includes("fareTiers") : index === 0
          }
        >
          {s.keys === null ? (
            <RecordDictionarySection
              sectionKey="catalog"
              record={data}
              editable={editable}
              depth={0}
              schema={schema}
              base={editable ? base : NO_BASE}
              onChange={(next) => onChange?.(next)}
            />
          ) : (
            node(
              (key) => s.keys?.includes(key) ?? false,
              editable && !s.readOnly,
            )
          )}
        </ConfigGroup>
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
