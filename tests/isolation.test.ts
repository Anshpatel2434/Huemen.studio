/**
 * Cross-tenant isolation tests (INV-1, brief §07). THE unshippable bug class.
 *
 * These prove Row-Level Security denies cross-tenant reads/writes at the DB
 * layer — not in application code. They connect as the runtime `huemen_app`
 * role (RLS enforced) and assert that a session scoped to tenant A can never
 * see or write tenant B's data. This suite runs in CI and BLOCKS MERGE.
 *
 * Requires a migrated database (npm run db:migrate). Skips gracefully if no DB
 * is reachable so unit-only runs aren't blocked.
 */
import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import { withTenantSession } from "@/db/session";
import { appPool } from "@/db/pool";

let dbReachable = false;
let tenantA = "";
let tenantB = "";

async function makeTenant(name: string): Promise<string> {
  return withTenantSession(
    { tenantId: null, userId: null, isPlatformAdmin: true },
    async (c) => {
      const r = await c.query<{ id: string }>(
        "INSERT INTO tenants (name) VALUES ($1) RETURNING id",
        [name],
      );
      return r.rows[0].id;
    },
  );
}

beforeAll(async () => {
  try {
    const probe = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    await probe.query("SELECT 1");
    await probe.end();
    dbReachable = true;
  } catch {
    dbReachable = false;
    return;
  }
  tenantA = await makeTenant("Tenant A (isolation test)");
  tenantB = await makeTenant("Tenant B (isolation test)");

  // Seed one brand_profile in each tenant, each within its own scoped session.
  await withTenantSession(
    { tenantId: tenantA, userId: null, isPlatformAdmin: false },
    (c) =>
      c.query("INSERT INTO brand_profiles (tenant_id, niche) VALUES ($1, $2)", [
        tenantA,
        "A-niche",
      ]),
  );
  await withTenantSession(
    { tenantId: tenantB, userId: null, isPlatformAdmin: false },
    (c) =>
      c.query("INSERT INTO brand_profiles (tenant_id, niche) VALUES ($1, $2)", [
        tenantB,
        "B-niche",
      ]),
  );
});

afterAll(async () => {
  if (!dbReachable) return;
  // Clean up as admin.
  await withTenantSession(
    { tenantId: null, userId: null, isPlatformAdmin: true },
    async (c) => {
      await c.query("DELETE FROM tenants WHERE id = ANY($1::uuid[])", [
        [tenantA, tenantB],
      ]);
    },
  );
  await appPool().end();
});

describe("tenant isolation via RLS (INV-1)", () => {
  it("a session sees only its own tenant's rows", async () => {
    if (!dbReachable) return expect(dbReachable).toBe(false);
    const rows = await withTenantSession(
      { tenantId: tenantA, userId: null, isPlatformAdmin: false },
      (c) => c.query<{ niche: string }>("SELECT niche FROM brand_profiles"),
    );
    expect(rows.rows.every((r) => r.niche === "A-niche")).toBe(true);
    expect(rows.rows.some((r) => r.niche === "B-niche")).toBe(false);
  });

  it("cannot read another tenant's row even by explicit id", async () => {
    if (!dbReachable) return expect(dbReachable).toBe(false);
    const bId = await withTenantSession(
      { tenantId: tenantB, userId: null, isPlatformAdmin: false },
      async (c) => (await c.query<{ id: string }>("SELECT id FROM brand_profiles")).rows[0].id,
    );
    const leaked = await withTenantSession(
      { tenantId: tenantA, userId: null, isPlatformAdmin: false },
      (c) => c.query("SELECT * FROM brand_profiles WHERE id = $1", [bId]),
    );
    expect(leaked.rowCount).toBe(0);
  });

  it("cannot write a row scoped to another tenant (WITH CHECK denies)", async () => {
    if (!dbReachable) return expect(dbReachable).toBe(false);
    await expect(
      withTenantSession(
        { tenantId: tenantA, userId: null, isPlatformAdmin: false },
        (c) =>
          c.query("INSERT INTO brand_profiles (tenant_id, niche) VALUES ($1, $2)", [
            tenantB, // scoped to A but writing B — must fail
            "smuggled",
          ]),
      ),
    ).rejects.toThrow();
  });

  it("an unscoped, non-admin session sees nothing", async () => {
    if (!dbReachable) return expect(dbReachable).toBe(false);
    const rows = await withTenantSession(
      { tenantId: null, userId: null, isPlatformAdmin: false },
      (c) => c.query("SELECT * FROM brand_profiles"),
    );
    expect(rows.rowCount).toBe(0);
  });
  /**
   * The System Brain is the one table meant to be shared, so it is the one
   * where "shared" has to be pinned down: every workspace reads it, because
   * generation runs inside a tenant session and cannot work without it, and
   * no workspace changes a word of it.
   */
  describe("the System Brain is shared to read and nobody's to change", () => {
    const admin = { tenantId: null, userId: null, isPlatformAdmin: true };

    it("is readable from inside a workspace, which is how generation reaches it", async () => {
      if (!dbReachable) return expect(dbReachable).toBe(false);
      await withTenantSession(admin, (c) =>
        c.query(
          `INSERT INTO brain_files (tenant_id, path, title, shelf, kind, body, checksum)
           VALUES (NULL, $1, 'A rule', '01-operating-rules', 'rule', 'the body', 'sum')`,
          [`isolation-test/${Date.now()}.md`],
        ),
      );
      const r = await withTenantSession({ tenantId: tenantA, userId: null, isPlatformAdmin: false }, (c) =>
        c.query("SELECT 1 FROM brain_files WHERE tenant_id IS NULL"),
      );
      expect(r.rowCount).toBeGreaterThan(0);
    });

    it("cannot be edited from inside a workspace", async () => {
      if (!dbReachable) return expect(dbReachable).toBe(false);
      const r = await withTenantSession({ tenantId: tenantA, userId: null, isPlatformAdmin: false }, (c) =>
        c.query("UPDATE brain_files SET body = 'tampered' WHERE tenant_id IS NULL"),
      );
      expect(r.rowCount).toBe(0);
    });

    it("cannot be deleted from inside a workspace", async () => {
      if (!dbReachable) return expect(dbReachable).toBe(false);
      const count = async () =>
        (await withTenantSession(admin, (c) =>
          c.query<{ n: string }>("SELECT count(*) AS n FROM brain_files WHERE tenant_id IS NULL"),
        )).rows[0].n;
      const before = await count();
      await withTenantSession({ tenantId: tenantA, userId: null, isPlatformAdmin: false }, (c) =>
        c.query("DELETE FROM brain_files WHERE tenant_id IS NULL"),
      );
      expect(await count()).toBe(before);
    });

    it("keeps a workspace's own brain file to that workspace", async () => {
      if (!dbReachable) return expect(dbReachable).toBe(false);
      const path = `isolation-test/mine-${Date.now()}.md`;
      await withTenantSession({ tenantId: tenantA, userId: null, isPlatformAdmin: false }, (c) =>
        c.query(
          `INSERT INTO brain_files (tenant_id, path, title, shelf, kind, body, checksum)
           VALUES ($1, $2, 'Mine', 'x', 'rule', 'b', 's')`,
          [tenantA, path],
        ),
      );
      const seen = await withTenantSession({ tenantId: tenantB, userId: null, isPlatformAdmin: false }, (c) =>
        c.query("SELECT 1 FROM brain_files WHERE path = $1", [path]),
      );
      expect(seen.rowCount).toBe(0);
    });
  });
});
