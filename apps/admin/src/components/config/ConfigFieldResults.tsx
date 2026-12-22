import type { ReactNode } from "react";
import { FIELD_SECTIONS, formatPathLabel } from "../../constants/config-meta";
import type { ConfigDomain } from "../../lib/admin-mock-data";
import { childSchema, fieldKind, schemaOf } from "../../lib/config-schema";
import { baseAt, Changed, PrimitiveControl } from "./ConfigFieldControls";

export function ConfigFieldResults({
  domain,
  draft,
  base,
  query,
  paths,
  errors,
  onChange,
}: {
  domain: ConfigDomain;
  draft: unknown;
  base: unknown;
  query: string;
  paths: string[];
  errors: ReadonlyMap<string, string>;
  onChange: (value: unknown) => void;
}) {
  const results: ReactNode[] = [];
  const readOnly = FIELD_SECTIONS[domain]
    .filter((section) => section.readOnly)
    .flatMap((section) => section.keys ?? []);
  const term = query.trim().toLowerCase();

  function visit(
    value: unknown,
    original: unknown,
    schema: ReturnType<typeof schemaOf>,
    path: string[],
    update: (next: unknown) => void,
  ) {
    const id = path.join(".");
    const error = errors.get(id);
    if (value && typeof value === "object") {
      if (error)
        results.push(
          <p
            key={id}
            tabIndex={-1}
            data-field-error
            className="text-sm text-destructive"
          >
            {formatPathLabel(id)} · {error}
          </p>,
        );
      for (const [key, child] of Object.entries(value)) {
        visit(
          child,
          baseAt(original, key),
          childSchema(schema, key),
          [...path, key],
          (next) => {
            if (Array.isArray(value)) {
              const items = value.slice();
              items[Number(key)] = next;
              update(items);
            } else update({ ...value, [key]: next });
          },
        );
      }
      return;
    }
    const label = formatPathLabel(id);
    if (
      !paths.includes(id) &&
      !error &&
      (!term || !`${label} ${id}`.toLowerCase().includes(term))
    )
      return;
    if (
      value != null &&
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean"
    )
      return;
    const key = path.at(-1)!;
    const editable =
      !readOnly.includes(path[0]!) && fieldKind(schema) !== "literal";
    results.push(
      <div
        key={id}
        data-field-error={error ? true : undefined}
        tabIndex={-1}
        className="space-y-2 rounded-xl border bg-card p-3 text-xs focus:ring-2 focus:ring-primary"
      >
        <p className="font-medium">{label}</p>
        <Changed base={original} value={value} onUndo={() => update(original)}>
          <PrimitiveControl
            fieldKey={key}
            value={value}
            kind={fieldKind(schema)}
            editable={editable}
            onChange={update}
          />
        </Changed>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>,
    );
  }
  visit(draft, base, schemaOf(domain), [], onChange);
  return results.length ? (
    <div className="grid gap-3 sm:grid-cols-2">{results}</div>
  ) : (
    <p role="status" className="text-sm text-muted-foreground">
      Không khớp bộ lọc. Đang lọc theo {query.trim() || "trường có lỗi"}.
    </p>
  );
}
