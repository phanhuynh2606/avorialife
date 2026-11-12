"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAdminStore } from "../lib/admin-store";
import { adminToken } from "../lib/admin-api";
import DashboardPage from "./dashboard/page";

export default function RootAdminPage() {
  const router = useRouter();
  const { isAuthenticated } = useAdminStore();

  useEffect(() => {
    if (!isAuthenticated && !adminToken.get()) {
      router.push("/login");
    }
  }, [isAuthenticated, router]);

  return <DashboardPage />;
}
