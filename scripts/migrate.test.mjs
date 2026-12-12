import { describe, expect, it } from "vitest";
import { parsePostgresConfig } from "./migrate.mjs";

describe("Migration DATABASE_URL Parser", () => {
  it("parses standard Supabase Session pooler URI", () => {
    const cfg = parsePostgresConfig(
      "postgresql://postgres.abcdefgh:simplePass123@aws-0-us-west-1.pooler.supabase.com:5432/postgres?sslmode=require"
    );
    expect(cfg.user).toBe("postgres.abcdefgh");
    expect(cfg.password).toBe("simplePass123");
    expect(cfg.host).toBe("aws-0-us-west-1.pooler.supabase.com");
    expect(cfg.port).toBe(5432);
    expect(cfg.database).toBe("postgres");
    expect(cfg.ssl).toEqual({ rejectUnauthorized: false });
  });

  it("handles unencoded special characters in passwords without TypeError: Invalid URL", () => {
    const cfg = parsePostgresConfig(
      "postgresql://postgres.abcdefgh:p@ss#w/rd?100%:foo!@aws-0-us-west-1.pooler.supabase.com:5432/postgres"
    );
    expect(cfg.user).toBe("postgres.abcdefgh");
    expect(cfg.password).toBe("p@ss#w/rd?100%:foo!");
    expect(cfg.host).toBe("aws-0-us-west-1.pooler.supabase.com");
    expect(cfg.port).toBe(5432);
    expect(cfg.database).toBe("postgres");
  });

  it("strips accidental surrounding quotes and supports percent-encoded passwords", () => {
    const cfg = parsePostgresConfig(
      '"postgresql://postgres.ref:my%40pass%231@aws-0-us-east-1.pooler.supabase.com:6543/postgres"'
    );
    expect(cfg.password).toBe("my@pass#1");
    expect(cfg.port).toBe(6543);
  });

  it("disables SSL for localhost connections", () => {
    const cfg = parsePostgresConfig(
      "postgresql://postgres:postgres@localhost:54322/postgres"
    );
    expect(cfg.ssl).toBe(false);
    expect(cfg.port).toBe(54322);
  });

  it("gives clear error messages for https URLs and unreplaced [YOUR-PASSWORD]", () => {
    expect(() =>
      parsePostgresConfig("https://abcdefgh.supabase.co")
    ).toThrow(/postgresql:\/\//i);

    expect(() =>
      parsePostgresConfig(
        "postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-us-west-1.pooler.supabase.com:5432/postgres"
      )
    ).toThrow(/\[YOUR-PASSWORD\]/);
  });
});
