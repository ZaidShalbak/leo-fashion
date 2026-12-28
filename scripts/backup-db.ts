// Downloads a backup of the store's database to this computer.
//
//   npm run db:backup                         # the database in .env (the live store on the Mac)
//   npm run db:backup -- --env .env.staging   # another env file
//   npm run db:backup -- --out ~/Desktop      # another folder (default ~/LeoFashionBackups)
//
// Needs pg_dump. On a Mac: `brew install libpq` (found automatically, no PATH change needed).
// Writes two files: <name>.dump (all store data: products, stock, orders, shifts, money…) and
// <name>-logins.dump (Supabase sign-ins, so restored accounts can still sign in). Only reads.
//
// Restore (into an EMPTY database only, e.g. a new Supabase project):
//   pg_restore --no-owner --no-privileges -d "<Session pooler string>" <name>.dump

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { parse } from "dotenv";
import { backupBaseName, backupConnectionString, backupLabel } from "../src/lib/backup";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

function fail(message: string): never {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

function findTool(name: string): string {
  const candidates = [
    "/opt/homebrew/opt/libpq/bin",
    "/usr/local/opt/libpq/bin",
    "/opt/homebrew/opt/postgresql@17/bin",
    "/usr/local/opt/postgresql@17/bin",
  ].map((dir) => path.join(dir, name));
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  const which = spawnSync("which", [name], { encoding: "utf8" });
  if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  return fail(`${name} isn't installed. On a Mac run: brew install libpq   (then run this again)`);
}

function sizeOf(file: string): string {
  const bytes = statSync(file).size;
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

const envFile = arg("--env") ?? ".env";
if (!existsSync(envFile)) fail(`${envFile} not found. Run this inside the leo-fashion folder.`);
const env = parse(readFileSync(envFile));
// The session pooler (DIRECT_URL, port 5432): pg_dump doesn't work through the
// transaction pooler (port 6543) that DATABASE_URL uses in production.
const url = env.DIRECT_URL || env.DATABASE_URL;
if (!url) fail(`${envFile} has no DIRECT_URL or DATABASE_URL.`);

const outDir = (arg("--out") ?? path.join(homedir(), "LeoFashionBackups")).replace(/^~(?=$|\/)/, homedir());
mkdirSync(outDir, { recursive: true });

const pgDump = findTool("pg_dump");
const pgRestore = findTool("pg_restore");
const connection = backupConnectionString(url);
const label = backupLabel(url);
const base = path.join(outDir, backupBaseName(label, new Date()));

console.log(`Backing up the ${label} database (${new URL(url).host}) to ${outDir} …`);

// 1. The store's own data and tables.
const dataFile = `${base}.dump`;
const data = spawnSync(
  pgDump,
  ["--format=custom", "--no-owner", "--no-privileges", "--schema=public", `--file=${dataFile}`, `--dbname=${connection}`],
  { stdio: ["ignore", "inherit", "inherit"] }
);
if (data.status !== 0) {
  fail(
    "pg_dump failed (see the message above). If it says the server version is newer, run " +
      "`brew upgrade libpq`. If it can't connect, check the project isn't paused in Supabase."
  );
}

// Check the file can be read back, and count what's in it.
const list = spawnSync(pgRestore, ["--list", dataFile], { encoding: "utf8" });
if (list.status !== 0) fail(`The backup file can't be read back: ${list.stderr}`);
const tables = list.stdout.split("\n").filter((line) => line.includes(" TABLE DATA ")).length;
if (tables === 0) fail("The backup has no tables in it. Check that DIRECT_URL points at the right project.");

// 2. Supabase sign-ins (not part of the public schema). Optional: a local
//    database has no auth schema, and a failure here doesn't spoil step 1.
const loginsFile = `${base}-logins.dump`;
const logins = spawnSync(
  pgDump,
  [
    "--format=custom",
    "--no-owner",
    "--no-privileges",
    "--data-only",
    "--table=auth.users",
    "--table=auth.identities",
    `--file=${loginsFile}`,
    `--dbname=${connection}`,
  ],
  { encoding: "utf8" }
);

console.log(`\n✓ Store data: ${dataFile} (${sizeOf(dataFile)}, ${tables} tables)`);
if (logins.status === 0 && existsSync(loginsFile)) {
  console.log(`✓ Sign-ins:   ${loginsFile} (${sizeOf(loginsFile)})`);
} else {
  rmSync(loginsFile, { force: true });
  console.log("! Sign-ins weren't backed up (normal for a local database).");
}
console.log("\nKeep a copy somewhere other than this computer too (Google Drive, iCloud, a USB stick).\n");
