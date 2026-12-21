import React, { useState } from "react";
import { adminApi } from "../../lib/admin-api";
import { Button } from "../ui";
import { formatFieldLabel, formatHumanValue } from "../../constants/config-meta";

type Change = { keys: string[]; from?: unknown; to?: unknown };
type Comparison = {
  version: number;
  code: unknown;
  missing: string[][];
  changes: Change[];
};

function read(value: unknown, keys: string[]) {
  return keys.reduce<unknown>(
    (v, k) =>
      v && typeof v === "object" && Object.hasOwn(v, k)
        ? (v as Record<string, unknown>)[k]
        : undefined,
    value,
  );
}

export function takeCode(live: unknown, rows: Change[]) {
  const draft = structuredClone(live);
  // diffPaths visits array indices in ascending order. Remove from the end.
  for (const { keys, to } of [
    ...rows.filter((r) => r.to !== undefined),
    ...rows.filter((r) => r.to === undefined).reverse(),
  ]) {
    if (!keys.length) return to;
    const parent = read(draft, keys.slice(0, -1)) as Record<string, unknown>;
    const key = keys.at(-1)!;
    if (
      Array.isArray(parent) &&
      to !== undefined &&
      Number(key) >= parent.length
    )
      parent.splice(Number(key), 0, to);
    else if (to !== undefined)
      Object.defineProperty(parent, key, {
        value: to,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    else if (Array.isArray(parent)) parent.splice(Number(key), 1);
    else delete parent[key];
  }
  return draft;
}

const show = (v: unknown) => JSON.stringify(v) ?? "Không có";

// "career › Các bậc nghề › dòng 3 › Xu mỗi phiếu": tên đối tượng (xe, món) ưu tiên hơn mã
function pathLabel(live: unknown, keys: string[]) {
  return keys
    .map((key, i) => {
      if (/^\d+$/.test(key)) return `dòng ${Number(key) + 1}`;
      const name = read(read(live, keys.slice(0, i + 1)), ["name"]);
      return typeof name === "string" ? name : formatFieldLabel(key);
    })
    .join(" › ");
}

function valueLabel(value: unknown, key?: string) {
  if (value !== null && typeof value === "object") {
    const name = read(value, ["name"]);
    return typeof name === "string" ? name : show(value);
  }
  // Khớp form Xe cộ: tốc độ lưu m/s nhưng Admin nhập theo km/h
  if (key === "speed" && typeof value === "number")
    return `${formatHumanValue(Math.round(value * 36) / 10)} km/h`;
  return formatHumanValue(value, key);
}

/** Chỉ liệt kê ô thật sự khác; giá trị chưa lưu nhưng trùng code thì không cần Admin làm gì. */
export function ComparisonTable({
  data,
  live,
  selected,
  toggle,
}: {
  data: Comparison;
  live: unknown;
  selected: number[];
  toggle?: (i: number) => void;
}) {
  return (
    <div className="overflow-auto max-h-96 rounded-lg border">
      <table className="w-full text-sm text-left">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th className="p-2">Mục</th>
            <th className="p-2">Đang chạy</th>
            <th className="p-2">Theo code</th>
          </tr>
        </thead>
        <tbody>
          {data.changes.map(({ keys, from, to }, i) => (
            <tr className="border-t align-top" key={show(keys)}>
              <td className="p-2">
                <label className="flex items-start gap-2">
                  {toggle && (
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={selected.includes(i)}
                      onChange={() => toggle(i)}
                    />
                  )}
                  <span>{pathLabel(live, keys)}</span>
                </label>
              </td>
              <td className="p-2 font-mono">{valueLabel(from, keys.at(-1))}</td>
              <td className="p-2 font-mono text-primary">
                {valueLabel(to, keys.at(-1))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CodeComparison({
  domain,
  version,
  live,
  canPublish,
  onDraft,
}: {
  domain: string;
  version: number;
  live: unknown;
  canPublish: boolean;
  onDraft: (data: unknown) => void;
}) {
  const [data, setData] = useState<Comparison>();
  const [selected, setSelected] = useState<number[]>([]);
  const [message, setMessage] = useState("");
  async function compare() {
    setMessage("Đang tải…");
    try {
      const result = await adminApi<Comparison>(`config/${domain}/code`);
      if (result.version !== version)
        throw Error("Phiên bản đã thay đổi. Hãy tải lại trang.");
      setData(result);
      setSelected(result.changes.map((_, i) => i));
      setMessage("");
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  function stage(value: unknown) {
    onDraft(value);
    setData(undefined);
    setSelected([]);
    setMessage(
      "Đã nạp vào bản nháp. Kiểm tra Schema để xem trước rồi xác nhận Publish.",
    );
  }
  return (
    <section className="rounded-xl border bg-card p-4 space-y-3">
      <Button
        variant="outline"
        onClick={() => (data ? setData(undefined) : compare())}
      >
        {data ? "Đóng so sánh" : "So với code"}
      </Button>
      {message && <p role="status">{message}</p>}
      {data && (
        <>
          {data.changes.length > 0 && <ComparisonTable
            data={data}
            live={live}
            selected={selected}
            toggle={
              canPublish
                ? (i) =>
                    setSelected((prev) =>
                      prev.includes(i)
                        ? prev.filter((n) => n !== i)
                        : [...prev, i],
                    )
                : undefined
            }
          />}
          {!data.changes.length ? (
            <p className="text-sm">
              Không có ô nào khác code. Không cần làm gì.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {data.changes.length} ô đang khác code. Bỏ chọn ô muốn giữ như
                hiện tại, bấm nút bên dưới để đưa vào bản nháp, rồi Validate và
                Publish như bình thường.
              </p>
              {canPublish && (
                <Button
                  disabled={!selected.length}
                  onClick={() =>
                    stage(
                      takeCode(
                        live,
                        data.changes.filter((_, i) => selected.includes(i)),
                      ),
                    )
                  }
                >
                  Lấy {selected.length} ô theo code
                </Button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
