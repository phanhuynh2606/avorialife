import React, { useEffect, useState } from "react";
import { adminApi } from "../lib/admin-api";

type Item = { code: string; name: string };

const label = (item: Item) => `${item.name} · ${item.code}`;

export function findRewardItem(items: Item[], input: string) {
  const value = input.trim().toLowerCase();
  const exact = items.find(
    (item) => item.code === value || label(item).toLowerCase() === value,
  );
  if (exact) return exact;
  const matches = items.filter((item) => item.name.toLowerCase() === value);
  return matches.length === 1 ? matches[0] : undefined;
}

export function useRewardItems() {
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    adminApi<Item[]>("items")
      .then(setItems)
      .catch(() =>
        setError("Không tải được vật phẩm. Tải lại trang để thử lại."),
      );
  }, []);
  return {
    findItem: (input: string) => findRewardItem(items, input),
    suggestions: (
      <>
        <datalist id="reward-items">
          {items.map((item) => (
            <option key={item.code} value={label(item)} />
          ))}
        </datalist>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </>
    ),
  };
}
