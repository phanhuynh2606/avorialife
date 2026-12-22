"use client";

import React from "react";
export { draftPayload, useAdminStore, useCan } from "./admin-zustand-store";

// Provider compatibility wrapper for Zustand store
export function AdminStoreProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
