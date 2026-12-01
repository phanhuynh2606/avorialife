"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { AdminShell } from "../../components/AdminShell";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  PageHeader,
} from "../../components/ui";
import { useAdminStore } from "../../lib/admin-store";

export default function GameConfigPage() {
  const { rawConfig, domainVersions } = useAdminStore();
  const entries = Object.entries(rawConfig);

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Cấu hình game toàn cục"
          description="Bản chụp cấu hình Published hiện hành từ máy chủ theo từng domain."
        >
          <Button asChild size="sm">
            <Link href="/config">
              Mở trình chỉnh sửa cấu hình
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </PageHeader>

        {entries.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              Đang tải cấu hình từ server…
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {entries.map(([domain, value]) => (
              <Card key={domain} className="overflow-hidden">
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border py-3.5">
                  <CardTitle className="font-mono text-sm uppercase">
                    {domain}
                  </CardTitle>
                  <span className="rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    v{domainVersions[domain as keyof typeof domainVersions] ?? 1}
                  </span>
                </CardHeader>
                <CardContent className="p-4">
                  <pre className="max-h-72 overflow-auto rounded-lg border border-border/70 bg-muted/40 p-3 font-mono text-xs leading-relaxed text-foreground/90">
                    {JSON.stringify(value, null, 2)}
                  </pre>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AdminShell>
  );
}
