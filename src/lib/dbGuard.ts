// Guards for scripts and tests that wipe or rewrite data, so they can't be
// pointed at the live store's database by mistake (the test suite once ran
// against production from a laptop whose .env held the live strings, and
// left TEST… discount codes in the real store). Pure, so it can be used from
// prisma.config.ts, prisma/seed.ts and vitest's global setup alike.

/** Environment variables, as in process.env. */
export type EnvVars = Readonly<Record<string, string | undefined>>;

/** The live store's Supabase project id (it's in every connection string). */
export const PRODUCTION_PROJECT_REF = "mwofxiudwsbagaiaazop";

/** True when a connection string or URL points at the live store's project. */
export function isProductionDatabaseUrl(url: string | undefined | null): boolean {
  return !!url && url.toLowerCase().includes(PRODUCTION_PROJECT_REF);
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** True when a Postgres connection string points at this machine. */
export function isLocalDatabaseUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** The connection strings a script may use, by env var name. */
export function databaseUrlsFromEnv(env: EnvVars): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["DATABASE_URL", "DIRECT_URL"] as const) {
    const value = env[key];
    if (value) out[key] = value;
  }
  return out;
}

/**
 * The reason `what` must not run against these connection strings, or null
 * when it may. `localOnly` additionally refuses every non-local database
 * (staging included), for the test suite.
 */
export function databaseGuardError(
  what: string,
  env: EnvVars,
  { localOnly = false }: { localOnly?: boolean } = {}
): string | null {
  const urls = databaseUrlsFromEnv(env);
  for (const [key, url] of Object.entries(urls)) {
    if (isProductionDatabaseUrl(url)) {
      return (
        `Refusing to run ${what}: ${key} points at the LIVE store's database ` +
        `(${PRODUCTION_PROJECT_REF}). It deletes or rewrites data. Point .env at a local or ` +
        `staging database (e.g. npx dotenv-cli -e .env.staging -- …) and try again.`
      );
    }
    if (localOnly && !isLocalDatabaseUrl(url)) {
      return (
        `Refusing to run ${what}: ${key} points at a remote database. The tests create and ` +
        `delete orders, users and stock, so they only run against local Postgres. Point .env ` +
        `at a local database, or set ALLOW_REMOTE_TEST_DB=1 to run them against staging.`
      );
    }
  }
  return null;
}

/**
 * Prisma CLI commands that can drop or reset a database. `migrate deploy`,
 * `migrate status` and `generate` are safe and stay allowed everywhere.
 */
export function isDestructivePrismaCommand(argv: readonly string[]): boolean {
  const args = argv.filter((a) => !a.startsWith("-"));
  const i = args.findIndex((a) => a === "migrate" || a === "db");
  if (i === -1) return false;
  const [group, sub] = [args[i], args[i + 1]];
  if (group === "migrate") return sub === "dev" || sub === "reset";
  return sub === "push" || sub === "seed";
}
