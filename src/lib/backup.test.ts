import { describe, expect, it } from "vitest";
import { backupBaseName, backupConnectionString, backupLabel } from "./backup";

describe("backup helpers", () => {
  it("keeps only options pg_dump understands, and requires SSL remotely", () => {
    expect(
      backupConnectionString(
        "postgresql://postgres.abc:p%40ss@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?pgbouncer=true&schema=public&connect_timeout=30"
      )
    ).toBe(
      "postgresql://postgres.abc:p%40ss@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?connect_timeout=30&sslmode=require"
    );
    expect(backupConnectionString("postgresql://u:p@localhost:5432/db?schema=public")).toBe(
      "postgresql://u:p@localhost:5432/db"
    );
    expect(backupConnectionString("postgresql://u:p@h.example.com/db?sslmode=disable")).toBe(
      "postgresql://u:p@h.example.com/db?sslmode=disable"
    );
  });

  it("labels and names backups", () => {
    expect(backupLabel("postgresql://postgres.mwofxiudwsbagaiaazop:p@x:5432/postgres")).toBe("live");
    expect(backupLabel("postgresql://u:p@localhost/db")).toBe("local");
    expect(backupLabel("postgresql://postgres.jgdayffnotntwwunthow:p@x/postgres")).toBe("staging");
    expect(backupBaseName("live", new Date(2026, 11, 28, 9, 5))).toBe("leo-fashion-live-2026-12-28-0905");
  });
});
