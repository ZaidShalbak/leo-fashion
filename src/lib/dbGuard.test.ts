import { describe, expect, it } from "vitest";
import {
  databaseGuardError,
  isDestructivePrismaCommand,
  isLocalDatabaseUrl,
  isProductionDatabaseUrl,
} from "./dbGuard";

const PROD = "postgresql://postgres.mwofxiudwsbagaiaazop:pw@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres";
const STAGING = "postgresql://postgres.jgdayffnotntwwunthow:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres";
const LOCAL = "postgresql://clothing:clothing@localhost:5432/clothing_store_dev";

describe("database guard", () => {
  it("recognises the live project and local databases", () => {
    expect(isProductionDatabaseUrl(PROD)).toBe(true);
    expect(isProductionDatabaseUrl("https://MWOFXIUDWSBAGAIAAZOP.supabase.co")).toBe(true);
    expect(isProductionDatabaseUrl(STAGING)).toBe(false);
    expect(isProductionDatabaseUrl(undefined)).toBe(false);
    expect(isLocalDatabaseUrl(LOCAL)).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://u:p@127.0.0.1:5432/db")).toBe(true);
    expect(isLocalDatabaseUrl(STAGING)).toBe(false);
    expect(isLocalDatabaseUrl("not a url")).toBe(false);
  });

  it("refuses production for scripts, but allows staging and local", () => {
    expect(databaseGuardError("seed", { DATABASE_URL: STAGING, DIRECT_URL: PROD })).toMatch(/DIRECT_URL.*LIVE/);
    expect(databaseGuardError("seed", { DATABASE_URL: STAGING, DIRECT_URL: STAGING })).toBeNull();
    expect(databaseGuardError("seed", { DATABASE_URL: LOCAL })).toBeNull();
  });

  it("only allows local databases for tests when asked", () => {
    expect(databaseGuardError("tests", { DATABASE_URL: STAGING }, { localOnly: true })).toMatch(/remote/);
    expect(databaseGuardError("tests", { DATABASE_URL: PROD }, { localOnly: true })).toMatch(/LIVE/);
    expect(databaseGuardError("tests", { DATABASE_URL: LOCAL, DIRECT_URL: LOCAL }, { localOnly: true })).toBeNull();
  });

  it("knows which Prisma commands can wipe a database", () => {
    const cli = (s: string) => ["node", "prisma", ...s.split(" ")];
    expect(isDestructivePrismaCommand(cli("migrate dev --name x"))).toBe(true);
    expect(isDestructivePrismaCommand(cli("migrate reset --force"))).toBe(true);
    expect(isDestructivePrismaCommand(cli("db push --force-reset"))).toBe(true);
    expect(isDestructivePrismaCommand(cli("db seed"))).toBe(true);
    expect(isDestructivePrismaCommand(cli("migrate deploy"))).toBe(false);
    expect(isDestructivePrismaCommand(cli("migrate status"))).toBe(false);
    expect(isDestructivePrismaCommand(cli("generate"))).toBe(false);
    expect(isDestructivePrismaCommand(cli("studio"))).toBe(false);
  });
});
