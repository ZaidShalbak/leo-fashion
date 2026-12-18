import "server-only";
import bwipjs from "bwip-js/node";

/**
 * The receipt number as a Code 128 barcode, so a return can find the sale
 * by scanning the receipt with the counter's scanner. Rendered to SVG on
 * the server; the input is a number, so the markup is fully generated.
 */
export function ReceiptBarcode({ receiptNumber }: { receiptNumber: number }) {
  const svg = bwipjs.toSVG({
    bcid: "code128",
    text: String(receiptNumber),
    height: 10,
    includetext: false,
  });
  return (
    <div
      aria-hidden="true"
      className="mx-auto my-2 h-12 w-40 [&>svg]:h-full [&>svg]:w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
