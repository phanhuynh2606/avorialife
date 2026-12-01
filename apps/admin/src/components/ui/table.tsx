"use client"

import * as React from "react"
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"

import { cn } from "@/lib/utils"

const Table = React.forwardRef<
  HTMLTableElement,
  React.HTMLAttributes<HTMLTableElement>
>(({ className, ...props }, ref) => (
  <div className="relative w-full overflow-auto">
    <table
      ref={ref}
      className={cn("w-full caption-bottom text-sm", className)}
      {...props}
    />
  </div>
))
Table.displayName = "Table"

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead
    ref={ref}
    className={cn("bg-muted/40 [&_tr]:border-b [&_tr]:border-border", className)}
    {...props}
  />
))
TableHeader.displayName = "TableHeader"

const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn("[&_tr:last-child]:border-0", className)}
    {...props}
  />
))
TableBody.displayName = "TableBody"

const TableFooter = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tfoot
    ref={ref}
    className={cn(
      "border-t bg-muted/40 font-medium [&>tr]:last:border-b-0",
      className
    )}
    {...props}
  />
))
TableFooter.displayName = "TableFooter"

const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
      "border-b border-border/70 transition-colors hover:bg-muted/40 data-[state=selected]:bg-primary/10",
      className
    )}
    {...props}
  />
))
TableRow.displayName = "TableRow"

const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "h-10 px-4 text-left align-middle text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground [&:has([role=checkbox])]:pr-0",
      className
    )}
    {...props}
  />
))
TableHead.displayName = "TableHead"

const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn("px-4 py-3 align-middle [&:has([role=checkbox])]:pr-0", className)}
    {...props}
  />
))
TableCell.displayName = "TableCell"

const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.HTMLAttributes<HTMLTableCaptionElement>
>(({ className, ...props }, ref) => (
  <caption
    ref={ref}
    className={cn("mt-4 text-sm text-muted-foreground", className)}
    {...props}
  />
))
TableCaption.displayName = "TableCaption"

type SortDir = "asc" | "desc"

// Quản lý trạng thái sort cột và sắp xếp mảng dữ liệu theo getter từng cột
function useTableSort<K extends string>(defaultKey: K | null = null, defaultDir: SortDir = "asc") {
  const [sortKey, setSortKey] = React.useState<K | null>(defaultKey)
  const [sortDir, setSortDir] = React.useState<SortDir>(defaultDir)

  const toggleSort = React.useCallback((key: K) => {
    setSortKey((prevKey) => {
      if (prevKey !== key) {
        setSortDir("asc")
        return key
      }
      setSortDir((prevDir) => {
        if (prevDir === "asc") return "desc"
        setSortKey(null)
        return "asc"
      })
      return prevKey
    })
  }, [])

  const sortRows = React.useCallback(
    <T,>(rows: readonly T[], getters: Partial<Record<K, (row: T) => string | number>>) => {
      if (!sortKey) return rows
      const getter = getters[sortKey]
      if (!getter) return rows
      const factor = sortDir === "asc" ? 1 : -1
      return [...rows].sort((a, b) => {
        const va = getter(a)
        const vb = getter(b)
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * factor
        return String(va).localeCompare(String(vb), "vi") * factor
      })
    },
    [sortKey, sortDir]
  )

  return { sortKey, sortDir, toggleSort, sortRows }
}

interface SortableTableHeadProps extends React.ThHTMLAttributes<HTMLTableCellElement> {
  sortKey: string
  activeKey: string | null
  direction: SortDir
  onSort: () => void
  align?: "left" | "right"
}

// Tiêu đề cột có nút bấm đổi chiều sắp xếp và icon trạng thái
function SortableTableHead({
  sortKey,
  activeKey,
  direction,
  onSort,
  align = "left",
  className,
  children,
  ...props
}: SortableTableHeadProps) {
  const isActive = activeKey === sortKey
  const Icon = !isActive ? ArrowUpDown : direction === "asc" ? ArrowUp : ArrowDown
  return (
    <TableHead
      aria-sort={isActive ? (direction === "asc" ? "ascending" : "descending") : "none"}
      className={cn(align === "right" && "text-right", className)}
      {...props}
    >
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "inline-flex items-center gap-1 font-medium hover:text-foreground transition-colors cursor-pointer select-none",
          align === "right" && "flex-row-reverse",
          isActive && "text-foreground font-semibold"
        )}
      >
        <span>{children}</span>
        <Icon className={cn("h-3.5 w-3.5 shrink-0", isActive ? "opacity-100" : "opacity-40")} />
      </button>
    </TableHead>
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
  SortableTableHead,
  useTableSort,
}
