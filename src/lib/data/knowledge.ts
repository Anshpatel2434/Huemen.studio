/**
 * knowledge/ -- the shelf the person owns (T5, migration 0034).
 *
 * His Personal Brain README defines it, so these functions implement his rules
 * rather than ours:
 *
 *   1. "The person adds, changes and removes. The system never writes here,
 *      except to file something the person asked it to keep." So there is no
 *      model call in this file, and nothing writes a row on the system's own
 *      initiative.
 *   2. "Nothing here is shared with any other person's brain." That is INV-1:
 *      RLS on the table, and every query inside withTenantSession.
 *   3. If an item contradicts facts/ or position/, the system says so and asks
 *      -- not built yet, see the note at the foot of this file.
 *
 * It belongs to the WORKSPACE, not a project: a person's shelf follows them
 * across every project, the way their voice does.
 *
 * Server-only.
 */
import "server-only";
import { withTenantSession } from "@/db/session";
import { isUuid } from "@/lib/content/ids";
import type { WorkspaceScope } from "./projects";

/** His card's four kinds: "my note | my document | someone else's work | a link". */
export const KNOWLEDGE_KINDS = ["note", "document", "theirs", "link"] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];

export const KIND_LABEL: Record<KnowledgeKind, string> = {
  note: "My note",
  document: "My document",
  theirs: "Someone else's work",
  link: "A link",
};

/** "May be quoted in public: yes | no | ask me". */
export const QUOTABLE = ["yes", "no", "ask"] as const;
export type Quotable = (typeof QUOTABLE)[number];

export const QUOTABLE_LABEL: Record<Quotable, string> = {
  yes: "May be quoted",
  no: "Never quoted",
  ask: "Ask me first",
};

export interface KnowledgeItem {
  id: string;
  title: string;
  kind: KnowledgeKind;
  about: string;
  useFor: string;
  quotable: Quotable;
  body: string;
  source: string | null;
  updatedAt: string;
}

export interface KnowledgeInput {
  title: string;
  kind: KnowledgeKind;
  about?: string;
  useFor?: string;
  quotable?: Quotable;
  body?: string;
  source?: string | null;
}

const asKind = (v: string): KnowledgeKind =>
  (KNOWLEDGE_KINDS as readonly string[]).includes(v) ? (v as KnowledgeKind) : "note";
const asQuotable = (v: string): Quotable =>
  (QUOTABLE as readonly string[]).includes(v) ? (v as Quotable) : "ask";

const trim = (v: string | null | undefined, max: number): string =>
  (v ?? "").trim().slice(0, max);

export async function listKnowledge(scope: WorkspaceScope): Promise<KnowledgeItem[]> {
  return withTenantSession(scope, async (c) => {
    const rows = (
      await c.query<{
        id: string; title: string; kind: string; about: string; use_for: string;
        quotable: string; body: string; source: string | null; updated_at: Date;
      }>(
        `SELECT id, title, kind, about, use_for, quotable, body, source, updated_at
           FROM knowledge_items ORDER BY updated_at DESC`,
      )
    ).rows;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      kind: asKind(r.kind),
      about: r.about,
      useFor: r.use_for,
      quotable: asQuotable(r.quotable),
      body: r.body,
      source: r.source,
      updatedAt: r.updated_at.toISOString(),
    }));
  });
}

/**
 * Add an item. Returns its id, or null when there is no title -- an untitled
 * shelf item is one the person cannot find again, so it is not kept.
 */
export async function addKnowledge(scope: WorkspaceScope, input: KnowledgeInput): Promise<string | null> {
  const title = trim(input.title, 200);
  if (!title) return null;
  return withTenantSession(scope, async (c) => {
    const r = await c.query<{ id: string }>(
      `INSERT INTO knowledge_items (tenant_id, title, kind, about, use_for, quotable, body, source, created_by)
       VALUES (app_current_tenant(), $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [title, asKind(input.kind), trim(input.about, 400), trim(input.useFor, 400),
       asQuotable(input.quotable ?? "ask"), trim(input.body, 20000),
       trim(input.source, 600) || null, scope.userId],
    );
    return r.rows[0]?.id ?? null;
  });
}

export async function updateKnowledge(scope: WorkspaceScope, id: string, input: KnowledgeInput): Promise<void> {
  if (!isUuid(id)) return;
  const title = trim(input.title, 200);
  if (!title) return;
  await withTenantSession(scope, (c) =>
    c.query(
      `UPDATE knowledge_items
          SET title=$2, kind=$3, about=$4, use_for=$5, quotable=$6, body=$7, source=$8, updated_at=now()
        WHERE id=$1`,
      [id, title, asKind(input.kind), trim(input.about, 400), trim(input.useFor, 400),
       asQuotable(input.quotable ?? "ask"), trim(input.body, 20000),
       trim(input.source, 600) || null],
    ),
  );
}

/** His rule 6 of memory/, and rule 1 of knowledge/: the person removes. */
export async function deleteKnowledge(scope: WorkspaceScope, id: string): Promise<void> {
  if (!isUuid(id)) return;
  await withTenantSession(scope, (c) => c.query("DELETE FROM knowledge_items WHERE id=$1", [id]));
}

/**
 * The shelf as the context block wants it: never the whole body of everything,
 * which would crowd out the voice, but every item's card so the model knows
 * what is on the shelf, and the body of the notes that are the person's own
 * views.
 *
 * Someone else's work is listed and never opened here: his rule is that it is
 * "a source to cite, never text to reuse", and the surest way to keep text out
 * of a draft is not to put it in the prompt.
 */
export async function knowledgeForContext(scope: WorkspaceScope): Promise<KnowledgeItem[]> {
  const all = await listKnowledge(scope);
  return all.slice(0, 40);
}

/*
 * Not built yet, and deliberately named rather than left to be discovered:
 *
 *  - Rule 3: "If an item contradicts facts/ or position/, the system says so
 *    and asks which is right." Needs a comparison we do not have.
 *  - Rule 4: "The system can suggest: you have told me this three times.
 *    Shall I keep it in knowledge?" The counting half of that already exists
 *    for voice (voice_edit_signals), so it is a producer away.
 *  - knowledge/admired.md (his 6 December addition): pieces by other people
 *    that stopped them, read for structure when planning a piece, with the
 *    source named if a shape is borrowed. It is a `theirs` item with a
 *    purpose, so the shelf can hold it before the planner reads it.
 */
