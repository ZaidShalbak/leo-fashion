"use client";

import { useEffect } from "react";
import { PrinterIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

const PAGE_STYLE_ID = "receipt-page-size";
const PX_PER_MM = 96 / 25.4;

/**
 * Makes the printed page exactly as long as the receipt, 80mm wide, with
 * no margins. A browser otherwise prints a full-length page (a long blank
 * strip on a receipt roll) plus its own date/URL header and footer, which
 * only appear in the page margins.
 */
function fitPageTo(elementId: string) {
  const element = document.getElementById(elementId);
  if (!element) return;
  const heightMm = Math.ceil(element.getBoundingClientRect().height / PX_PER_MM) + 6;
  let style = document.getElementById(PAGE_STYLE_ID);
  if (!style) {
    style = document.createElement("style");
    style.id = PAGE_STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = `@page { size: 80mm ${heightMm}mm; margin: 0; }`;
}

/**
 * Print button. `autoPrint` opens the print dialog on load (`?print=1`);
 * `fitTo` (an element id) sizes the page to a receipt, also when printing
 * with Ctrl+P.
 */
export function ReceiptActions({
  autoPrint,
  label,
  fitTo,
}: {
  autoPrint: boolean;
  label: string;
  fitTo?: string;
}) {
  useEffect(() => {
    if (!fitTo) return;
    const onBeforePrint = () => fitPageTo(fitTo);
    window.addEventListener("beforeprint", onBeforePrint);
    return () => window.removeEventListener("beforeprint", onBeforePrint);
  }, [fitTo]);

  useEffect(() => {
    if (!autoPrint) return;
    // Let images (the logo) settle before the dialog snapshots the page.
    const timer = setTimeout(() => {
      if (fitTo) fitPageTo(fitTo);
      window.print();
    }, 300);
    return () => clearTimeout(timer);
  }, [autoPrint, fitTo]);

  return (
    <Button
      type="button"
      onClick={() => {
        if (fitTo) fitPageTo(fitTo);
        window.print();
      }}
      className="print:hidden"
    >
      <PrinterIcon /> {label}
    </Button>
  );
}
