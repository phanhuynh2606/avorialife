"use client"

import * as React from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"

import { cn } from "@/lib/utils"

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      "inline-flex h-9 items-center justify-center rounded-lg bg-muted/70 border border-border/60 p-1 text-muted-foreground",
      className
    )}
    {...props}
  />
))
TabsList.displayName = TabsPrimitive.List.displayName

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm",
      className
    )}
    {...props}
  />
))
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className
    )}
    {...props}
  />
))
TabsContent.displayName = TabsPrimitive.Content.displayName

export interface TabItem<T extends string = string> {
  id: T
  label: string
  count?: number
  badge?: string
}

interface LegacyTabsProps<T extends string = string> {
  items: TabItem<T>[]
  activeId: T
  onChange: (id: T) => void
  variant?: "pill" | "underline"
}

// Bỏ onChange của div để TS phân biệt được hai dạng, dùng onValueChange thay thế
type RootProps = Omit<React.ComponentPropsWithoutRef<typeof TabsPrimitive.Root>, "onChange"> & {
  items?: never
}

// Giữ API cũ (items/activeId/onChange) cho 7 trang admin; không có `items` thì là Radix Root chuẩn
function Tabs<T extends string = string>(props: LegacyTabsProps<T> | RootProps) {
  if (!props.items) return <TabsPrimitive.Root {...props} />
  const { items, activeId, onChange, variant = "pill" } = props
  const underline = variant === "underline"
  return (
    <TabsPrimitive.Root value={activeId} onValueChange={(v) => onChange(v as T)}>
      <TabsList
        className={cn(
          "max-w-full justify-start overflow-x-auto",
          underline && "h-auto w-full rounded-none border-b bg-transparent p-0"
        )}
      >
        {items.map((tab) => (
          <TabsTrigger
            key={tab.id}
            value={tab.id}
            className={cn(
              "gap-1.5",
              underline &&
                "rounded-none border-b-2 border-transparent px-4 py-3 data-[state=active]:border-primary data-[state=active]:shadow-none"
            )}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="rounded-full bg-muted px-1.5 text-[11px]">{tab.count}</span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
    </TabsPrimitive.Root>
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
