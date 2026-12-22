import { Suspense } from "react";
import { AdminShell } from "../../components/AdminShell";
import { OpsDashboard } from "../../components/ops/OpsDashboard";

export default function OpsPage() {
  return (
    <AdminShell>
      <Suspense fallback={null}>
        <OpsDashboard />
      </Suspense>
    </AdminShell>
  );
}
