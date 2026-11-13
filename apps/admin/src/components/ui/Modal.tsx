"use client";

import React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./dialog";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}

// Modal dialog chuẩn bọc trên Shadcn Dialog, giữ nguyên props cũ
export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  maxWidth = "480px",
}: ModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        style={{ maxWidth }}
        className="w-[calc(100%-2rem)] gap-0 p-0 overflow-hidden"
      >
        <DialogHeader className="px-6 py-5 border-b border-border text-left">
          <DialogTitle className="text-base font-bold text-foreground">
            {title}
          </DialogTitle>
          {description ? (
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              {description}
            </DialogDescription>
          ) : null}
        </DialogHeader>
        <div className="p-6 max-h-[80vh] overflow-y-auto">{children}</div>
      </DialogContent>
    </Dialog>
  );
}
