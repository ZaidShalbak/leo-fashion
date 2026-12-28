import "dotenv/config";
import { defineConfig, env } from "prisma/config";
import { databaseGuardError, isDestructivePrismaCommand } from "./src/lib/dbGuard";

// `migrate dev`, `migrate reset`, `db push` and `db seed` can drop or wipe a
// database, so they never run against the live store. `migrate deploy` (how
// production gets its migrations) and `migrate status` stay allowed.
if (isDestructivePrismaCommand(process.argv)) {
  const error = databaseGuardError(`"prisma ${process.argv.slice(2).join(" ")}"`, process.env);
  if (error) throw new Error(error);
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // `npx prisma migrate dev` runs this after applying migrations.
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Migrations run against the direct (non-pooled) connection — this
    // matters once DATABASE_URL points at a connection pooler (e.g.
    // Supabase's PgBouncer) in production. Locally DATABASE_URL and
    // DIRECT_URL point at the same database. Runtime queries (src/server/db.ts)
    // use DATABASE_URL independently via the driver adapter.
    url: env("DIRECT_URL"),
  },
});
