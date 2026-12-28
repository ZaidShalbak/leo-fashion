// Helpers for scripts/backup-db.ts (pure, so they're unit-tested).

import { isLocalDatabaseUrl, isProductionDatabaseUrl } from "./dbGuard";

/**
 * A Prisma connection string made safe for pg_dump: Prisma-only options
 * (pgbouncer, schema, connection_limit…) make libpq refuse the URL, so only
 * the options libpq understands are kept, and remote databases get
 * sslmode=require.
 */
export function backupConnectionString(url: string): string {
  const parsed = new URL(url);
  const keep = new URLSearchParams();
  for (const key of ["sslmode", "connect_timeout"]) {
    const value = parsed.searchParams.get(key);
    if (value) keep.set(key, value);
  }
  if (!keep.has("sslmode") && !isLocalDatabaseUrl(url)) keep.set("sslmode", "require");
  parsed.search = keep.toString();
  return parsed.toString();
}

/** "live", "local" or "staging", for the backup's file name. */
export function backupLabel(url: string): "live" | "local" | "staging" {
  if (isProductionDatabaseUrl(url)) return "live";
  return isLocalDatabaseUrl(url) ? "local" : "staging";
}

/** e.g. leo-fashion-live-2026-12-28-2135 (local time of the machine). */
export function backupBaseName(label: string, now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp =
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `leo-fashion-${label}-${stamp}`;
}
