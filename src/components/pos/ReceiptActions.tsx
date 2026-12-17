"use client";

import { useEffect } from "react";
import { PrinterIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Print button for the receipt page; `autoPrint` opens the print dialog on load (`?print=1`). */
export function ReceiptActions({ autoPrint, label }: { autoPrint: boolean; label: string }) {
  useEffect(() => {
    if (!autoPrint) return;
    // Let images (the logo) settle before the dialog snapshots the page.
    const timer = setTimeout(() => window.print(), 300);
    return () => clearTimeout(timer);
  }, [autoPrint]);

  return (
    <Button type="button" onClick={() => window.print()} className="print:hidden">
      <PrinterIcon /> {label}
    </Button>
  );
}
