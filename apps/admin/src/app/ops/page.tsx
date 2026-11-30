import { AdminShell } from "../../components/AdminShell";
import { OpsDashboard } from "../../components/ops/OpsDashboard";

export default function OpsPage() {
  return (
    <AdminShell>
      <OpsDashboard />
    </AdminShell>
  );
}
