import type { ProductStatus } from "@prisma/client";

import { Badge } from "@/components/ui/badge";

// Active green, draft grey, archived muted amber: readable at a glance.
const STATUS_CLASS: Record<ProductStatus, string> = {
  draft: "border-transparent bg-slate-100 text-slate-800",
  active: "border-transparent bg-green-100 text-green-900",
  archived: "border-transparent bg-amber-50 text-amber-900",
};

export function ProductStatusBadge({ status, label }: { status: ProductStatus; label: string }) {
  return (
    <Badge variant="outline" className={`rounded-full px-2.5 font-semibold ${STATUS_CLASS[status]}`}>
      {label}
    </Badge>
  );
}
