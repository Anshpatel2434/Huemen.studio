/**
 * Reading and writing the Personal Brand Core (T9, migration 0037).
 *
 * Three parts that had no home before: his CORE.md one-pager, who may be
 * named, and the decisions made once. Voice, look, facts, offers, knowledge
 * and memory already had theirs.
 *
 * Server-only.
 */
import "server-only";
import { withTenantSession } from "@/db/session";
import { DECISION_SUBJECTS, EMPTY_CORE, parseCore, type BrandCore } from "@/lib/brand/core";
import type { WorkspaceScope } from "./projects";

/** His six subjects, seeded so the screen asks them rather than waiting. */
export { DECISION_SUBJECTS } from "@/lib/brand/core";

export type NamingAnswer = "yes" | "no" | "ask";

export interface Person {
  id: string;
  name: string;
  whoTheyAre: string;
  mayBeNamed: NamingAnswer;
  mayBeDescribed: boolean;
  theirYesOn: string | null;
  notes: string;
}

export interface Decision {
  id: string;
  subject: string;
  decision: string;
  why: string;
  decidedOn: string | null;
}

export async function loadCore(scope: WorkspaceScope): Promise<BrandCore> {
  return withTenantSession(scope, async (c) => {
    const r = await c.query<{ core: unknown }>(
      "SELECT core FROM brand_profiles WHERE tenant_id=$1 ORDER BY (status='active') DESC, created_at LIMIT 1",
      [scope.tenantId],
    );
    return r.rows[0] ? parseCore(r.rows[0].core) : EMPTY_CORE;
  });
}

/** Returns false when there is no profile to hold it, rather than reporting a save that did not happen. */
export async function saveCore(scope: WorkspaceScope, core: BrandCore): Promise<boolean> {
  const clean = parseCore(core as unknown);
  return withTenantSession(scope, async (c) => {
    const r = await c.query(
      `UPDATE brand_profiles SET core=$1::jsonb, updated_at=now()
        WHERE tenant_id=$2
          AND id = (SELECT id FROM brand_profiles WHERE tenant_id=$2
                     ORDER BY (status='active') DESC, created_at LIMIT 1)`,
      [JSON.stringify(clean), scope.tenantId],
    );
    return (r.rowCount ?? 0) > 0;
  });
}

export async function listPeople(scope: WorkspaceScope): Promise<Person[]> {
  return withTenantSession(scope, async (c) => {
    const r = await c.query<{
      id: string; name: string; who_they_are: string; may_be_named: NamingAnswer;
      may_be_described: boolean; their_yes_on: Date | null; notes: string;
    }>(
      "SELECT id, name, who_they_are, may_be_named, may_be_described, their_yes_on, notes FROM brand_people WHERE tenant_id=$1 ORDER BY lower(name)",
      [scope.tenantId],
    );
    return r.rows.map((x) => ({
      id: x.id,
      name: x.name,
      whoTheyAre: x.who_they_are,
      mayBeNamed: x.may_be_named,
      mayBeDescribed: x.may_be_described,
      theirYesOn: x.their_yes_on ? x.their_yes_on.toISOString().slice(0, 10) : null,
      notes: x.notes,
    }));
  });
}

export async function savePerson(scope: WorkspaceScope, p: Omit<Person, "id"> & { id?: string }): Promise<boolean> {
  const name = p.name.trim();
  if (!name) return false;
  return withTenantSession(scope, async (c) => {
    const r = await c.query(
      `INSERT INTO brand_people (tenant_id, name, who_they_are, may_be_named, may_be_described, their_yes_on, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (tenant_id, lower(name)) DO UPDATE
          SET who_they_are=EXCLUDED.who_they_are, may_be_named=EXCLUDED.may_be_named,
              may_be_described=EXCLUDED.may_be_described, their_yes_on=EXCLUDED.their_yes_on,
              notes=EXCLUDED.notes, updated_at=now()`,
      [scope.tenantId, name, p.whoTheyAre.trim(), p.mayBeNamed, p.mayBeDescribed, p.theirYesOn || null, p.notes.trim()],
    );
    return (r.rowCount ?? 0) > 0;
  });
}

export async function deletePerson(scope: WorkspaceScope, id: string): Promise<boolean> {
  return withTenantSession(scope, async (c) => {
    const r = await c.query("DELETE FROM brand_people WHERE id=$1 AND tenant_id=$2", [id, scope.tenantId]);
    return (r.rowCount ?? 0) > 0;
  });
}

/**
 * His rule, as the one function that answers it: "Not on the list means not
 * named." An unknown name is never permission -- it is "ask", which is what
 * puts [CONFIRM: may X be named?] in a draft rather than the name.
 */
export function namingAnswer(people: Person[], name: string): NamingAnswer {
  const found = people.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
  return found ? found.mayBeNamed : "ask";
}

export async function listDecisions(scope: WorkspaceScope): Promise<Decision[]> {
  return withTenantSession(scope, async (c) => {
    // His six are always offered, answered or not, so the screen asks them.
    await c.query(
      `INSERT INTO brand_decisions (tenant_id, subject)
       SELECT $1, s FROM unnest($2::text[]) AS s
       ON CONFLICT (tenant_id, lower(subject)) DO NOTHING`,
      [scope.tenantId, [...DECISION_SUBJECTS]],
    );
    const r = await c.query<{ id: string; subject: string; decision: string; why: string; decided_on: Date | null }>(
      "SELECT id, subject, decision, why, decided_on FROM brand_decisions WHERE tenant_id=$1 ORDER BY created_at",
      [scope.tenantId],
    );
    return r.rows.map((x) => ({
      id: x.id,
      subject: x.subject,
      decision: x.decision,
      why: x.why,
      decidedOn: x.decided_on ? x.decided_on.toISOString().slice(0, 10) : null,
    }));
  });
}

export async function saveDecision(scope: WorkspaceScope, d: { subject: string; decision: string; why: string }): Promise<boolean> {
  const subject = d.subject.trim();
  if (!subject) return false;
  const answered = !!d.decision.trim();
  return withTenantSession(scope, async (c) => {
    const r = await c.query(
      `INSERT INTO brand_decisions (tenant_id, subject, decision, why, decided_on)
       VALUES ($1,$2,$3,$4, CASE WHEN $5 THEN CURRENT_DATE ELSE NULL END)
       ON CONFLICT (tenant_id, lower(subject)) DO UPDATE
          SET decision=EXCLUDED.decision, why=EXCLUDED.why,
              -- The date is when it was decided, so it is not moved by a later
              -- wording change, and it is cleared if the answer is taken away.
              decided_on = CASE WHEN $5 THEN COALESCE(brand_decisions.decided_on, CURRENT_DATE) ELSE NULL END,
              updated_at = now()`,
      [scope.tenantId, subject, d.decision.trim(), d.why.trim(), answered],
    );
    return (r.rowCount ?? 0) > 0;
  });
}

/** The decisions that are actually settled, for the context block. */
export const settled = (all: Decision[]): Decision[] => all.filter((d) => !!d.decision.trim());
