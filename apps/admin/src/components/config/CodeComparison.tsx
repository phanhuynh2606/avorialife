import React, { useState } from "react";
import { adminApi } from "../../lib/admin-api";
import { Button } from "../ui";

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
  const missing = data.missing.filter(
    (keys) => !data.changes.some((c) => show(c.keys) === show(keys)),
  );
  return (
    <div className="overflow-auto max-h-96">
      <table className="w-full text-sm text-left">
        <thead>
          <tr>
            <th>Đường dẫn</th>
            <th>Đang chạy</th>
            <th>Code</th>
          </tr>
        </thead>
        <tbody>
          {[
            ...data.changes,
            ...missing.map((keys) => ({
              keys,
              from: read(live, keys),
              to: read(data.code, keys),
            })),
          ].map(({ keys, from, to }, i) => (
            <tr className="border-t align-top break-all" key={show(keys)}>
              <td className="py-2 pr-3">
                <label>
                  {toggle && i < data.changes.length && (
                    <input
                      type="checkbox"
                      checked={selected.includes(i)}
                      onChange={() => toggle(i)}
                    />
                  )}{" "}
                  {keys.join(".")}
                </label>
                {data.missing.some((k) => show(k) === show(keys)) && (
                  <div className="text-muted-foreground">
                    Thiếu trong bản lưu
                  </div>
                )}
              </td>
              <td className="pr-3">{show(from)}</td>
              <td>{show(to)}</td>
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
          <ComparisonTable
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
          />
          {!data.changes.length && !data.missing.length ? (
            <p>Giá trị đang chạy khớp với code.</p>
          ) : (
            canPublish && (
              <>
                <p className="text-sm">
                  Thay bản nháp nhóm này bằng bản đang chạy có các dòng đã chọn
                  hoặc toàn bộ giá trị code. Chỉ áp dụng sau khi Publish.
                </p>
                {data.missing.length > 0 && (
                  <p className="text-sm">
                    Khi xuất bản cả bảng, các giá trị đang lấy từ code cũng được
                    lưu vào phiên bản mới.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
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
                    Lấy {selected.length} dòng từ code
                  </Button>
                  <Button variant="outline" onClick={() => stage(data.code)}>
                    Đặt lại theo code
                  </Button>
                </div>
              </>
            )
          )}
        </>
      )}
    </section>
  );
}
