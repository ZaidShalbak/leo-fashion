"use client";

import { usePathname } from "@/i18n/navigation";
import { SearchBox } from "./SearchBox";

/** The phone header's search pill, left out on /search, which has its own. */
export function MobileHeaderSearch() {
  const pathname = usePathname();
  if (pathname.startsWith("/search")) return null;
  return (
    <div className="px-2 pb-3 sm:hidden">
      <SearchBox alwaysOpen />
    </div>
  );
}
