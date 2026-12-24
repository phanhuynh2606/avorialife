"use client";

import Link from "next/link";
import {
  ADMIN_OBSERVATIONS,
  type AdminJobRow,
  type AdminJobsReport,
} from "@avoria/contracts";
import { AdminShell } from "../../components/AdminShell";
import { CodeDetails } from "../../components/CodeDetails";
import { EmptyList } from "../../components/EmptyList";
import { reportNumber, ReportTable } from "../../components/ReportTable";
import { PageHeader } from "../../components/ui";
import { useAdminReport } from "../../hooks/use-admin-report";

const jobCells = (job: AdminJobRow) => [
  <div key={job.code} className="min-w-28 font-medium">
    {job.name}
    {job.benchmark && (
      <span className="block text-xs text-muted-foreground">Mốc so sánh</span>
    )}
    <CodeDetails code={job.code} />
  </div>,
  reportNumber.format(job.shifts),
  reportNumber.format(BigInt(job.xu)),
  job.xuPerHour === null ? "—" : reportNumber.format(job.xuPerHour),
];

export default function JobsPage() {
  const report = useAdminReport<AdminJobsReport>(ADMIN_OBSERVATIONS.JOBS);
  const { data } = report;
  return (
    <AdminShell>
      <div className="space-y-5">
        <PageHeader
          title="Nghề và bằng lái"
          description="Ca đã đóng và lượt thi đã có kết quả trong 7 ngày gần nhất."
        >
          <Link href="/analytics" className="text-sm text-primary underline">
            Phân tích dòng Xu
          </Link>
        </PageHeader>
        {!data ? (
          <EmptyList {...report} />
        ) : (
          <>
            <ReportTable
              title="Tiền công theo nghề"
              description="Xu/giờ tính từ tổng tiền công và tổng thời gian làm ca. Shipper là mốc so sánh, tính sau phí nền tảng và trước chi phí nhiên liệu."
              columns={["Nghề", "Ca đã đóng", "Xu đã trả", "Xu/giờ"]}
              rows={data.jobs.map(jobCells)}
            />
            <ReportTable
              title="Ca làm thêm"
              description="Ca ngắn đã trả công, có dữ liệu từ 24/12/2026. Không gồm ca bỏ dở. Mỗi người tối đa 3 ca một ngày nên Xu/giờ chỉ tính lúc đang làm."
              columns={["Việc", "Ca đã trả", "Xu đã trả", "Xu/giờ"]}
              rows={data.sideJobs.map(jobCells)}
            />
            <ReportTable
              title="Kết quả sát hạch"
              description="Tính lượt mở trong 7 ngày qua. Lượt bỏ dở hoặc hết hạn đã đóng được tính vào nhóm không đỗ."
              columns={["Hạng bằng", "Đỗ", "Không đỗ", "Tỷ lệ đỗ"]}
              rows={data.exams.map(({ license, passed, failed }) => [
                license,
                passed,
                failed,
                `${reportNumber.format((100 * passed) / (passed + failed))}%`,
              ])}
            />
          </>
        )}
      </div>
    </AdminShell>
  );
}
