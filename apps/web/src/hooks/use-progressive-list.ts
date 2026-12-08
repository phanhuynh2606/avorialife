"use client";

import { startTransition, useEffect, useState } from "react";

const IMMEDIATE_LIMIT = 100;
const BATCH_SIZE = 24;

export function useProgressiveList(length: number, listKey: string): number {
  const [progress, setProgress] = useState({ listKey, limit: BATCH_SIZE });
  const limit = progress.listKey === listKey ? progress.limit : BATCH_SIZE;
  if (progress.listKey !== listKey) setProgress({ listKey, limit });

  useEffect(() => {
    if (length <= IMMEDIATE_LIMIT || limit >= length) return;
    const frame = requestAnimationFrame(() => {
      startTransition(() =>
        setProgress({ listKey, limit: limit + BATCH_SIZE }),
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [length, limit, listKey]);

  return length <= IMMEDIATE_LIMIT ? length : Math.min(length, limit);
}
