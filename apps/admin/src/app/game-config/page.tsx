"use client";

import React from "react";
import { AdminShell } from "../../components/AdminShell";
import { PageHeader } from "../../components/ui";
import { useAdminStore } from "../../lib/admin-store";

export default function GameConfigPage() {
  const { rawConfig, domainVersions } = useAdminStore();
  return (
    <AdminShell>
      <PageHeader title="Cấu hình game toàn cục" description="Dữ liệu cấu hình hiện hành từ server." />
      {Object.keys(rawConfig).length === 0 ? <p>Đang tải cấu hình…</p> :
        Object.entries(rawConfig).map(([domain, value]) => (
          <section key={domain} className="my-4 rounded-lg border bg-white p-4">
            <h2>{domain} · v{domainVersions[domain as keyof typeof domainVersions]}</h2>
            <pre className="overflow-auto text-xs">{JSON.stringify(value, null, 2)}</pre>
          </section>
        ))}
      <p>Chỉnh sửa và publish tại trang Cấu hình.</p>
    </AdminShell>
  );
}
