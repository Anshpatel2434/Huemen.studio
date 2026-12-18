/**
 * Cross-tenant tests for the studio data paths added with the workspace UI
 * (content generation + history, pillars, ideas, calendar, offers, usage logs).
 * Tenant A writes through the real feature functions; tenant B must read
 * nothing back and must not be able to mutate A's rows (INV-1).
 */
import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import { withTenantSession } from "@/db/session";
import { DESIGN_THRESHOLD, decideDesignProposal, learnedTweaks, listDesignProposals, recordDesignChange } from "@/lib/data/design-training";
import { DEFAULT_TWEAKS } from "@/lib/visual/design";
import { createProject, deleteProject, getProject, unlockStage, type ProjectScope } from "@/lib/data/projects";
import { generateContentFromPillars, generateVisuals, listVisuals, parsePillarLines } from "@/lib/data/pipeline";
import { appPool } from "@/db/pool";
import { generateContent, listContent, patchContent, updateContent } from "@/lib/data/content";
import { captureIdea, createOffer, createPillar, listIdeas, listOffers, listPillars, addCalendarEntry, listCalendar, reorderPillars } from "@/lib/data/planning";
import { loadUsage } from "@/lib/data/insights";

let dbReachable = false;
let A: ProjectScope;
let B: ProjectScope;
let A2: ProjectScope; // a second project in tenant A

async function makeTenant(name: string): Promise<string> {
  return withTenantSession({ tenantId: null, userId: null, isPlatformAdmin: true }, async (c) =>
    (await c.query<{ id: string }>("INSERT INTO tenants (name) VALUES ($1) RETURNING id", [name])).rows[0].id,
  );
}

beforeAll(async () => {
  try {
    const probe = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
    await probe.query("SELECT 1");
    await probe.end();
    dbReachable = true;
  } catch {
    return;
  }
  const ta = await makeTenant("Studio A (test)");
  const tb = await makeTenant("Studio B (test)");
  const wa = { tenantId: ta, userId: null, isPlatformAdmin: false };
  const wb = { tenantId: tb, userId: null, isPlatformAdmin: false };
  A = { ...wa, projectId: await createProject(wa, "A project") };
  A2 = { ...wa, projectId: await createProject(wa, "A second project") };
  B = { ...wb, projectId: await createProject(wb, "B project") };
});

afterAll(async () => {
  if (!dbReachable) return;
  await withTenantSession({ tenantId: null, userId: null, isPlatformAdmin: true }, (c) =>
    c.query("DELETE FROM tenants WHERE id = ANY($1::uuid[])", [[A.tenantId, B.tenantId]]),
  );
  await appPool().end();
});

describe("studio data paths are tenant-isolated", () => {
  it("content, history and logs written by A are invisible to B", async () => {
    if (!dbReachable) return;
    const id = await generateContent(A, { format: "linkedin_post", topic: "isolation" });
    const a = await listContent(A);
    expect(a.map((c) => c.id)).toContain(id);
    expect(a.find((c) => c.id === id)!.history.length).toBe(2);
    expect(await listContent(B)).toEqual([]);
    expect((await loadUsage(A)).textThisMonth).toBeGreaterThan(0);
    expect((await loadUsage(B)).textThisMonth).toBe(0);

    // B cannot update A's item even with its id.
    await updateContent(B, id, { hook: "pwned", body: "", cta: "", pillarId: null, status: "approved" });
    expect((await listContent(A)).find((c) => c.id === id)!.hook).not.toBe("pwned");
  });

  it("pillars, ideas, calendar and offers written by A are invisible to B", async () => {
    if (!dbReachable) return;
    await createPillar(A, "Behind the scenes");
    await captureIdea(A, "A behind the scenes story");
    await addCalendarEntry(A, { date: "2026-10-01", pillarId: null, channel: "linkedin", topic: "t", hookAngle: "", cta: "" });
    await createOffer(A, { name: "Cohort", format: "", promise: "", deliverables: ["x"], pricingLogic: "" });

    expect((await listPillars(A)).length).toBe(1);
    const ideas = await listIdeas(A);
    expect(ideas[0].pillarId).toBe((await listPillars(A))[0].id); // auto-tagged
    expect((await listCalendar(A, "2026-01-01", "2026-12-31")).length).toBe(1);
    expect((await listOffers(A)).length).toBe(1);

    expect(await listPillars(B)).toEqual([]);
    expect(await listIdeas(B)).toEqual([]);
    expect(await listCalendar(B, "2026-01-01", "2026-12-31")).toEqual([]);
    expect(await listOffers(B)).toEqual([]);
  });
});

describe("the design system learns (T7)", () => {
  it("a correction repeated becomes a proposal, and a yes changes where the next piece starts", async () => {
    if (!dbReachable) return;
    // A workspace needs somewhere to keep the answer: a visual identity, which
    // hangs off a brand profile.
    // Written inside each tenant's own session: RLS is forced on both tables,
    // so there is no way in from outside a tenant, which is the point.
    for (const t of [A.tenantId, B.tenantId]) {
      await withTenantSession({ tenantId: t, userId: null, isPlatformAdmin: false }, async (c) => {
        const bp = (await c.query<{ id: string }>("INSERT INTO brand_profiles (tenant_id) VALUES ($1) RETURNING id", [t])).rows[0].id;
        await c.query("INSERT INTO visual_identities (tenant_id, brand_profile_id) VALUES ($1, $2)", [t, bp]);
      });
    }

    // Under the threshold it is still counting: a run of experiments is not a
    // decision, so nothing is offered back.
    for (let i = 0; i < DESIGN_THRESHOLD - 1; i++) {
      await recordDesignChange(A, { ...DEFAULT_TWEAKS, scale: 1.1 });
    }
    expect(await listDesignProposals(A)).toEqual([]);

    await recordDesignChange(A, { ...DEFAULT_TWEAKS, scale: 1.1 });
    const proposed = await listDesignProposals(A);
    expect(proposed).toHaveLength(1);
    expect(proposed[0].says).toContain("110%");

    // B must not see, nor be able to answer, a proposal about A's look.
    expect(await listDesignProposals(B)).toEqual([]);
    expect(await decideDesignProposal(B, proposed[0].id, true)).toBe(false);
    expect((await learnedTweaks(A)).scale).toBe(DEFAULT_TWEAKS.scale);

    // A's own yes lands. Asserted on the value read back, not on the SQL:
    // jsonb_set creates only the last element of a path, so a nested write can
    // report success and change nothing (18 December).
    expect(await decideDesignProposal(A, proposed[0].id, true)).toBe(true);
    expect((await learnedTweaks(A)).scale).toBe(1.1);
    expect(await listDesignProposals(A)).toEqual([]);
    // B's own defaults are untouched by A's training.
    expect((await learnedTweaks(B)).scale).toBe(DEFAULT_TWEAKS.scale);
  });

  it("a no changes nothing and does not come straight back", async () => {
    if (!dbReachable) return;
    for (let i = 0; i < DESIGN_THRESHOLD; i++) {
      await recordDesignChange(A, { ...DEFAULT_TWEAKS, align: "center" });
    }
    const p = (await listDesignProposals(A)).find((x) => x.kind === "align");
    expect(p).toBeTruthy();
    expect(await decideDesignProposal(A, p!.id, false)).toBe(true);
    expect((await learnedTweaks(A)).align).toBe(DEFAULT_TWEAKS.align);
    // Correcting it once more does not put the same question back.
    await recordDesignChange(A, { ...DEFAULT_TWEAKS, align: "center" });
    expect((await listDesignProposals(A)).some((x) => x.kind === "align")).toBe(false);
  });
});

describe("projects", () => {
  it("B cannot resolve A's project, even by id", async () => {
    if (!dbReachable) return;
    expect(await getProject({ tenantId: B.tenantId, userId: null, isPlatformAdmin: false }, A.projectId)).toBeNull();
    // A B-scope reads none of A's pillars: RLS keys on tenant, and pillars are
    // now the WORKSPACE's rather than any one project's.
    expect(await listPillars(B)).toEqual([]);
  });

  it("pillars are shared across a workspace; content stays with its own piece", async () => {
    if (!dbReachable) return;
    // Migration 0007: one brand per workspace, so both projects see the same
    // pillars. A piece's content belongs to that piece alone.
    await createPillar(A, "Shared pillar");
    expect((await listPillars(A2)).map((p) => p.name)).toContain("Shared pillar");
    expect(await listContent(A2)).toEqual([]);
  });

  it("steps unlock in order and never skip", async () => {
    if (!dbReachable) return;
    await expect(unlockStage(A2, "visual")).rejects.toThrow(/skip/);
    await unlockStage(A2, "content");
    await createPillar(A2, "Only pillar");
    // Pillars are the workspace's, so a run drafts from every one of them.
    const pillarCount = (await listPillars(A2)).length;
    expect(await generateContentFromPillars(A2, { perPillar: 1, format: "linkedin_post", onlyEmpty: true }))
      .toBe(pillarCount);
    expect(await generateVisuals(A2, { scheme: 1, approvedOnly: false })).toBe(pillarCount);
    expect((await getProject(A2, A2.projectId))!.stage).toBe("visual");
    expect((await listVisuals(A2)).length).toBe(pillarCount * 3);
    expect(await listVisuals(B)).toEqual([]);
  });

  it("canvas edits: reorder pillars and patch copy/pillar in place, scoped to the project", async () => {
    if (!dbReachable) return;
    const x = await createPillar(A2, "Second");
    const y = await createPillar(A2, "Third");
    const rest = (await listPillars(A2)).map((p) => p.id).filter((id) => id !== x && id !== y);
    const order = [y, ...rest, x];
    await reorderPillars(A2, order);
    expect((await listPillars(A2)).map((p) => p.id)).toEqual(order);
    // Another tenant naming these ids changes nothing.
    await reorderPillars(B, [x, y, ...rest]);
    expect((await listPillars(A2)).map((p) => p.id)).toEqual(order);

    const item = (await listContent(A2))[0];
    await patchContent(A2, item.id, { hook: "Edited on the canvas" });
    let now = (await listContent(A2)).find((c) => c.id === item.id)!;
    expect(now.hook).toBe("Edited on the canvas");
    expect(now.body).toBe(item.body); // untouched fields stay
    expect(now.status).toBe("edited");

    await patchContent(A2, item.id, { pillarId: y });
    now = (await listContent(A2)).find((c) => c.id === item.id)!;
    expect(now.pillarId).toBe(y);

    // Pillars are the workspace's, so one created from another project in the
    // same workspace is a legitimate home for this piece (migration 0007).
    const sibling = await createPillar(A, "Also this workspace");
    await patchContent(A2, item.id, { pillarId: sibling });
    expect((await listContent(A2)).find((c) => c.id === item.id)!.pillarId).toBe(sibling);

    // A pillar belonging to another WORKSPACE is still refused.
    const foreign = await createPillar(B, "Another workspace entirely");
    await patchContent(A2, item.id, { pillarId: foreign });
    expect((await listContent(A2)).find((c) => c.id === item.id)!.pillarId).toBe(sibling);

    // The judge's answers quote the draft, so they come off it when the words
    // change -- otherwise a person fixes the fault and is still told it is
    // there (17 December). Written straight onto the row, because what is
    // under test is the edit, not the asking.
    const verdict = JSON.stringify([
      { stage: "draft", note: "Written" },
      { stage: "judge", note: "1 of the five came back no.", answers: [{ question: "true", answer: "no", fromPiece: "a claim", fromBrain: "not on file", because: "not backed", change: "delete it" }] },
    ]);
    const pipelineOf = async (scope: ProjectScope, id: string) =>
      withTenantSession(scope, async (c) =>
        (await c.query<{ stages: string[] }>(
          "SELECT COALESCE(ARRAY(SELECT s->>'stage' FROM jsonb_array_elements(pipeline) s), '{}') AS stages FROM content_items WHERE id = $1", [id],
        )).rows[0]?.stages ?? [],
      );
    const putVerdict = async () =>
      withTenantSession(A2, (c) => c.query("UPDATE content_items SET pipeline = $2::jsonb WHERE id = $1", [item.id, verdict]));

    await putVerdict();
    expect(await pipelineOf(A2, item.id)).toEqual(["draft", "judge"]);
    // A pillar move is not a change to the words, so the verdict stands.
    await patchContent(A2, item.id, { pillarId: y });
    expect(await pipelineOf(A2, item.id)).toEqual(["draft", "judge"]);
    // Changing the copy on the canvas drops it, and keeps the other stages.
    await patchContent(A2, item.id, { hook: "Different words entirely" });
    expect(await pipelineOf(A2, item.id)).toEqual(["draft"]);

    // Same rule through the edit panel.
    await putVerdict();
    const cur = (await listContent(A2)).find((c) => c.id === item.id)!;
    // Saving the same words back is not a change: the verdict still applies.
    await updateContent(A2, item.id, { hook: cur.hook, body: cur.body, cta: cur.cta, pillarId: cur.pillarId, status: "edited" });
    expect(await pipelineOf(A2, item.id)).toEqual(["draft", "judge"]);
    await updateContent(A2, item.id, { hook: "Rewritten by hand", body: cur.body, cta: cur.cta, pillarId: cur.pillarId, status: "edited" });
    expect(await pipelineOf(A2, item.id)).toEqual(["draft"]);
    await patchContent(A2, item.id, { hook: "Edited on the canvas", pillarId: sibling });

    // B cannot patch A's piece.
    await patchContent(B, item.id, { hook: "pwned" });
    expect((await listContent(A2)).find((c) => c.id === item.id)!.hook).toBe("Edited on the canvas");
  });

  it("deleting a piece takes its content, and leaves the brand alone", async () => {
    if (!dbReachable) return;
    const ws = { tenantId: A.tenantId, userId: null, isPlatformAdmin: false };
    const D: ProjectScope = { ...ws, projectId: await createProject(ws, "To delete") };
    await generateContent(D, { format: "linkedin_post", topic: "gone soon" });
    const pillarsBefore = (await listPillars(ws)).length;

    // B naming A's project id deletes nothing.
    expect(await deleteProject({ ...B, projectId: D.projectId })).toBe(false);
    expect(await getProject(ws, D.projectId)).not.toBeNull();

    expect(await deleteProject(D)).toBe(true);
    expect(await getProject(ws, D.projectId)).toBeNull();
    expect(await listContent(D)).toEqual([]);
    // The workspace's pillars are the BRAND's, not this piece's: deleting one
    // post must never take the brand down with it (migration 0007).
    expect((await listPillars(ws)).length).toBe(pillarsBefore);
    // Usage history is kept for the workspace.
    expect((await loadUsage(A)).textThisMonth).toBeGreaterThan(0);
  });

  it("parses pillar lines from the pillar_set template output", () => {
    expect(parsePillarLines("1. Contrarian takes :: Where I disagree\n- Proof :: Wins\nnoise")).toEqual([
      { name: "Contrarian takes", description: "Where I disagree" },
      { name: "Proof", description: "Wins" },
    ]);
  });
});
