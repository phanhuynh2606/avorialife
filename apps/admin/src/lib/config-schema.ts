import { CONFIG_SCHEMAS } from "@avoria/game-config";

// Đọc cấu trúc Zod (v3) để form biết đủ trường kể cả trường tuỳ chọn chưa có trong bản Published
type Z =
  | { _def: Record<string, unknown>; shape?: Record<string, Z>; element?: Z }
  | undefined;

export type FieldKind = "number" | "string" | "boolean" | "literal" | "other";

const WRAPPERS = ["innerType", "schema", "in"];

function unwrap(s: Z): Z {
  let cur = s;
  for (let i = 0; cur && i < 10; i++) {
    const key = WRAPPERS.find((k) => cur!._def[k]);
    if (!key) break;
    cur = cur._def[key] as Z;
  }
  return cur;
}

export function schemaOf(domain: string): Z {
  return (CONFIG_SCHEMAS as unknown as Record<string, Z>)[domain];
}

/** Schema con theo key (object) hoặc phần tử (array). */
export function childSchema(s: Z, key: string): Z {
  const u = unwrap(s);
  if (!u) return undefined;
  if (u.shape) return u.shape[key];
  if (u._def.typeName === "ZodArray") return u._def.type as Z;
  if (u._def.typeName === "ZodRecord") return u._def.valueType as Z;
  return undefined;
}

/** Danh sách key nếu schema là object, [] nếu không. */
export function objectKeys(s: Z): string[] {
  const u = unwrap(s);
  return u?.shape ? Object.keys(u.shape) : [];
}

/** Số phần tử cố định của mảng (z.array().length(n)); form không cho thêm/xóa. */
export function exactLength(s: Z) {
  return (unwrap(s)?._def.exactLength as { value: number } | null | undefined)
    ?.value;
}

export function emptyComposite(s: Z) {
  const field = unwrap(s);
  if (field?.shape) return {};
  if (field?._def.typeName === "ZodArray")
    return objectKeys(childSchema(s, "0")).length ? [{}] : [];
  return undefined;
}

export function fieldKind(s: Z): FieldKind {
  switch (unwrap(s)?._def.typeName) {
    case "ZodNumber":
      return "number";
    case "ZodString":
    case "ZodEnum":
      return "string";
    case "ZodBoolean":
      return "boolean";
    case "ZodLiteral":
      return "literal";
    default:
      return "other";
  }
}

export function configFieldErrors(
  domain: keyof typeof CONFIG_SCHEMAS,
  draft: unknown,
) {
  const errors = new Map<string, string>();
  const result = CONFIG_SCHEMAS[domain].safeParse(draft);
  if (!result.success)
    for (const issue of result.error.issues) {
      let message = issue.message;
      if (issue.code === "too_small" && issue.type === "number")
        message = issue.inclusive
          ? `Nhập số từ ${issue.minimum} trở lên.`
          : `Nhập số lớn hơn ${issue.minimum}.`;
      if (issue.code === "too_big" && issue.type === "number")
        message = issue.inclusive
          ? `Nhập số không quá ${issue.maximum}.`
          : `Nhập số nhỏ hơn ${issue.maximum}.`;
      if (issue.code === "invalid_type" && issue.expected === "integer")
        message = "Nhập số nguyên.";
      errors.set(issue.path.join("."), message);
    }
  return errors;
}
