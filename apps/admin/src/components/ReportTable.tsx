import type { ReactNode } from "react";
import { EmptyList } from "./EmptyList";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui";

export const reportNumber = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 1,
});
export const reportTime = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

export function ReportTable({
  title,
  description,
  columns,
  rows,
  pagination,
}: {
  title: string;
  description?: string;
  columns: string[];
  rows: ReactNode[][];
  pagination?: { page: number; hasMore: boolean; setPage(page: number): void };
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyList />
        ) : (
          <Table aria-label={title}>
            <TableHeader>
              <TableRow>
                {columns.map((name) => (
                  <TableHead key={name} scope="col">
                    {name}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, index) => (
                <TableRow key={index}>
                  {row.map((cell, j) => (
                    <TableCell key={j}>{cell}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {pagination && (pagination.page > 1 || pagination.hasMore) && (
          <nav
            aria-label={`Phân trang ${title}`}
            className="mt-4 flex flex-wrap items-center gap-2"
          >
            <Button
              size="sm"
              variant="outline"
              disabled={pagination.page === 1}
              onClick={() => pagination.setPage(pagination.page - 1)}
            >
              Trang trước
            </Button>
            <span className="px-1 text-sm text-muted-foreground">
              Trang {pagination.page}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={!pagination.hasMore}
              onClick={() => pagination.setPage(pagination.page + 1)}
            >
              Trang sau
            </Button>
          </nav>
        )}
      </CardContent>
    </Card>
  );
}
