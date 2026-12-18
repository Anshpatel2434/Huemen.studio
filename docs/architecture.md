# Architecture note — Hueman.studio

Companion to [`AGENTS.md`](../AGENTS.md) (orientation) and the build brief. This
is the "architecture note" required at handover (brief §11, TASKS P4-14).

## Shape

Next.js (App Router) monolith + Postgres. No exotic infra — the client owns and
runs this after handover, in their own accounts.

```
Browser ── Next.js (RSC, server actions, route handlers) ──┬── Postgres (RLS)        tenant data, rate limits, logs
   │                                                       ├── Object storage (S3)   uploads; served via signed app links
   │                                                       ├── AI facade             Claude (stand-in writer locally)
   │                                                       └── Resend                sign-in links and invites
   └── direct upload (presigned PUT) ──────────────────────── Object storage
```

There is no job queue: every generation runs in the request (the `jobs` table
exists, unused; see `docs/phase-two.md`). Long chains are bounded by
`AI_TEXT_TIMEOUT_MS` and, on serverless hosts, the function time limit.

## Tenant isolation (INV-1) — the load-bearing design

Two lines of defence, DB first:

1. **Postgres RLS (primary).** Every table has `tenant_id` (`tenants` is keyed
   by `id`); every table has `ENABLE` + `FORCE ROW LEVEL SECURITY` and a
   `tenant_isolation` policy keyed to `app.current_tenant` (a transaction-local
   GUC). See [`migrations/0002_rls.sql`](../migrations/0002_rls.sql) and each
   later migration. Cross-table links that a foreign key would otherwise allow
   across tenants are keyed `(id, tenant_id)` (0010, 0011, 0013, 0019).
2. **Application scope (secondary).** The app connects as the non-owner role
   `huemen_app`, so RLS always applies; the migrator refuses to finish if that
   role is a superuser or has BYPASSRLS. Every request-serving query runs inside
   [`withTenantSession`](../src/db/session.ts), which sets the GUCs from the
   VERIFIED session — never from client input. Access is refused early by
   [`resolveScope`](../src/lib/auth/scope.ts); workspace pages and handlers run
   with the admin flag off.

Admin cross-tenant reads (workspace management + usage analytics) are an
*additional* `admin_all` policy on management/log tables only. Client CONTENT
tables have no admin bypass, so an admin-code bug cannot leak one client's
content to another.

Tested from three sides, all in CI and blocking merge:
[`tests/isolation.test.ts`](../tests/isolation.test.ts) (cross-tenant reads and
writes fail), [`tests/security.test.ts`](../tests/security.test.ts) (RLS
enabled, forced and with a policy on every table, read from the catalog; no
views; role reach), [`tests/endpoint-gates.test.ts`](../tests/endpoint-gates.test.ts)
(every server action and route checks a session, scope or signed link).

## Identity and sessions

Invite-only, passwordless ([`src/lib/auth`](../src/lib/auth)). A person proves
who they are with a one-time emailed link (signed, 15 minutes, used up on
sign-in; opening the link shows a Continue button so mail scanners can't use it
up). The session is a signed cookie that carries its own 8-hour expiry; the
account is re-read on every request, so turning someone off, archiving their
workspace or changing their role applies at once. Roles: owner-admin (every
workspace), coach (own organisation + assigned workspaces), client (own
workspace). Production refuses the dev one-click sign-in and the example secret.

## The brand context object (INV-2) — the anti-drift design

`brand_profiles + voice_packs (or the legacy voice_guides) + visual_identities`,
with pillars, strategy answers and offers, compose into ONE serialised,
versioned block via [`buildBrandContext`](../src/lib/context/context-builder.ts)
(pure, unit-tested) loaded by
[`loadBrandContext`](../src/lib/context/context-loader.ts). Every prompt is
assembled by the AI facade as **system template + context block + task input**.
`CONTEXT_VERSION` names the block's shape; what is stamped on each content item
is the template version that wrote it (`prompt_version`, `prompt_template_id`).
No module builds its own context: [`tests/context-invariant.test.ts`](../tests/context-invariant.test.ts)
fails the build if data or page code writes brand data into a task input.

### The System Brain in the block

The client's craft — his rules, recipes, format cards and drills — lives in
`brain_files` (shared rows, `tenant_id IS NULL`, migration 0032) and reaches a
prompt through the *same* builder, as a `brain` input. It is not glued on by
whoever is generating; a second place that assembles craft is how two parts of
the product start behaving differently.

What a run carries is decided by
[`selectBrain`](../src/lib/brain/select.ts) (pure, no database) and fetched by
[`loadBrain`](../src/lib/brain/load.ts). The rule it implements is the brain's
own, `01-operating-rules/load-order.md`: *"Read only what the job needs."* So
the load is per task — the format card for writing, `ai-writing-rules` for the
second pass, the judge for a check, the visual files for a visual, and for a
short reply nothing at all. A recipe names its drills in the table it ends
with, and those are resolved against the craft shelf; the whole method for a
LinkedIn point-of-view post is 18 files and ~42,800 characters, which is what
`DEFAULT_BUDGET` was measured against rather than guessed at.

Two kinds of absence are kept apart, because they mean different things to the
model. A **gap** is a file the brain has not got, and the rule's instruction
travels with it: *"Say which one, and what the piece will lack because of it.
Do not fill the gap from general knowledge."* A **trim** is a file the brain
has and this run did not carry. Both also become context warnings, so a log
shows them without anyone hunting.

The brain is opt-in per call (`loadBrandContext(..., { brain: { format } })`):
the generation paths pass it, the pages that only want a completeness score do
not, since fetching forty thousand characters of craft to print a number is
waste.

## Request to piece — the one pipeline (T10)

Five named stages, in [`lib/pipeline/stages`](../src/lib/pipeline/stages.ts):
**select → load → draft → judge → ship**. Every job runs the same path rather
than each module arranging its own, and the run is written to
`content_items.pipeline` (migration 0033) with the recipe stamped on
`content_items.recipe` beside `prompt_version`. The record is the point: *was
this judged before it shipped?* is a column, not a question for whoever
shipped it.

**select** ([`lib/pipeline/select`](../src/lib/pipeline/select.ts)) chooses one
of his recipes. Their conditions are prose — *"has, or can be asked for, a real
moment that set the thought off"* — so the candidates go to the model with
their own `Use when` and `Don't use when` attached, through the
`recipe_selector` prompt template. Narrowed by platform first. Returning **no
recipe** is a valid answer: the format card carries the instruction, and three
of his six recipes refuse outright, which a selector that always returns
something would launder away. A path his brain does not hold is refused too.

**load** and **draft** are `prepareDraft` and `generateText`; the chosen recipe
is passed to the brain loader, so the selection is *loaded* (recipe + the
drills it names), not merely recorded. A regenerate reuses the piece's own
recipe — a steer changes direction within a method, not the method.

**Except for a document.** `pdf_guide`, `proposal`, `case_study` and
`business_document` skip the selector entirely, because every recipe he has
written is for a post or an audit: asked which of them fits a proposal, the
selector said "no recipe" four times out of four, at a strong-model call each
time. The rule is written against the data, not the four keys — if no recipe
path names the format's family *and* the format is a document, there are no
candidates and the stage answers without a call. Write a recipe whose path
names one of them and it narrows to it and the selector runs again.

The selector costs **one strong-model call per draft**, and that is deliberate.
The cheap route was tried (17 December) and chose the story recipe for a job
with no story on file, quoting that recipe's own condition back as its reason
— the exact failure the stage exists to prevent. On the streamed path it runs
before the first token, so the route sends a notice naming the recipe rather
than leaving the canvas blank while it decides.

### Documents

Four of the ten jobs are **documents**, not posts: several sections read in
order, by someone who opened the thing on purpose. They share a `document`
channel and a `document: true` flag on the format row, which is what everything
else keys off — the prompt's shape and length rules, the one-version default,
the selector skip, and the page-shaped preview on the canvas. Adding the flag
to a format is all it takes; nothing is keyed to the four names.

The body is **markdown** and the storage is unchanged: the title is the first
line, the next step the last, so `splitDraft` reads a document exactly like a
post. A document is **as long as its promise** rather than as long as their
posts (measuring a proposal against their LinkedIn length produced a four-line
proposal), and it **drafts one version**, because two full proposals is two
documents to read before choosing.

`pdf_guide` and `proposal` follow his own cards. `case_study` and
`business_document` have **no card of his**, so their shape is ours — the load
stage records *"Brand context only: his brain has no card for this format"*
rather than claiming a card it did not load, and the brain loader reports the
missing card as a gap inside the prompt. See [`format-map.md`](format-map.md).

**judge** puts the five questions to a finished piece
([`lib/pipeline/judge`](../src/lib/pipeline/judge.ts)) — is it true, is it safe
to publish, is it theirs, is it worth a stranger's time, does it fit the
format. It is **asked, never automatic**: a model call happens when a person
presses the button, not on every render. The model's answers go through
`vetAnswers` ([`lib/voice/judge`](../src/lib/voice/judge.ts)) before anyone
sees them — evidence must be quoted from the piece, a no must name a change,
and a no on *true* marks the rest unasked, because a piece that is not true
yet is not checked for voice. The vetted answers are written onto
`content_items.pipeline` as the judge stage, so the screen reads them back off
the piece rather than holding them in the browser across a revalidation.

They are **dropped whenever the piece's copy changes**, in the same statement
as the write, through both paths (`updateContent` and `patchContent`). The
answers quote the draft — "delete this sentence", with the sentence — so a
verdict that outlives the words it was about is worse than none: a person
fixes the fault and is still told it is there. A pillar move is not a copy
change and keeps them.

Writing a stage goes through `putStage`
([`lib/pipeline/record`](../src/lib/pipeline/record.ts)), shared by the judge
and the ship gate, which replaces the same stage and re-sorts by `STAGES`
order — so a judge run after a hold cannot sit below the ship stage.

**ship**
([`lib/pipeline/ship`](../src/lib/pipeline/ship.ts)) runs the facts check and
is a gate. Voice findings are shown, facts findings refuse: drift is theirs to
accept, an unsupported claim published under their name is not. The check is
code (`lib/voice/facts`), not a model call, so the gate is free and cannot be
flaky. Approving goes through it — the save writes `edited` and the gate grants
`approved`, so there is no second door — and a held piece keeps its reason on
the row, because the page revalidates and client state would not survive it.

## The Personal Brand Core (T9)

His `_template/CORE.md` — "read first, every time. One page" — is
`lib/brand/core` (pure) and `lib/data/brand-core` (storage, migration 0037).
It **leads the context block**, ahead of the brand foundation.

### Lines are not strings

Every line carries one of his three marks:

| Mark | Means | May be |
|---|---|---|
| `passed` | A named test, run by a named person | relied on in a piece |
| `candidate` | Our reading, from their files | used to shape a draft, reported as open |
| `needs` | Not answered | named as a gap, never invented |

`parseLine` **refuses to let a line claim `passed`** unless it names both the
test and who ran it; without them it falls back to `candidate`. Drop that and
the mark becomes decoration, which loses the only thing separating what the
person confirmed from what we guessed for them.

Everything typed into onboarding is written `candidate`. A form has run no
test and named nobody. Marking it `passed` would be a lie with the shape of
provenance.

The block says the rule once and tags lines `[candidate]`; repeating the full
sentence per line cost ~1,000 characters of every prompt and taught nothing.

### Who may be named

`brand_people` is his `who-may-be-named.md`, and he writes that "the Judge's
question 2 reads this file". `namingAnswer` returns **`ask`** for anyone not
listed — never `yes`. "Not on the list means not named." The block instructs
the model to write `[CONFIRM: may they be named?]` rather than the name.

### If you add a screen to onboarding

Two things bit when T9 added three:

- `resumeScreen` resolved to **hardcoded indices** that were positions in the
  old seven-screen list. Resolve by name (`screenIndex("draft")`), never by
  number.
- Each screen is reached by the previous one's `advanceAction`. Insert a
  screen and the one before it still skips past. `tests/brand-core.test.ts`
  now fails if any screen is unreachable.

## Infographics (T6)

An infographic is an artboard like a post image: a row on `image_assets` with
`kind = 'infographic'`, whose `params.infographic` holds the parts
(`lib/visual/infographic`). Migration 0036 adds the kind to the allow-list;
nothing else in the schema changed.

**The model writes parts, never markup and never a picture.** The client's own
rule is "visuals are written as code and rendered", and following it literally
is what buys us four things at once: the brand's type and colour stay in force,
the legibility floor stays measurable, no image model is asked to spell
anything, and the person can edit the result instead of redrawing it. If you
are ever tempted to let a model emit HTML here, those four are what you lose.

- `lib/visual/infographic` — the seven kinds, their caps, the parser. Never
  trusts what comes back: an unknown kind, a missing title, or too few items
  for the kind gives null rather than a broken artboard.
- `lib/visual/selector` — the client's content→visual table and his
  tie-breakers, including his first question: *does this need a visual at all?*
- `lib/pipeline/infographic` — the run. Selector → task → parse → **figure
  check** → save.
- `visual/infographic-layouts.tsx` — the templates, drawn from T7's tokens.
- `visual/infographic-editor.tsx` — editing the parts by hand.

### The figure check

His rule: "The chart is drawn from the real numbers. No numbers, no chart."
`unsupportedFigures` compares the digits on the card against the piece plus its
brand context, and `makeOne` **refuses** rather than drawing. This is in code
because a model told to be careful about numbers will report that it was.

Only `stat` and `chart` print a figure, so only they are checked.

### Two rules that are easy to break again

- **One emphasis.** "If two stand out, neither does." The parser keeps the
  first and the editor's radio makes a second impossible. Any new template
  must mark the emphasised item in a second way as well as colour — never by
  colour alone.
- **One design a piece.** Every artboard of a piece shares one design; the
  panel reads the piece, not the row. `saveInfographic` inherits from a
  sibling and only falls back to the trained defaults when there are none.
  Writing defaults regardless silently overrode the person's own design.

## The design system, and how it learns (T7)

A design system is more than a palette and two fonts. `visual_identities.core`
carries a **token set** (`lib/visual/tokens`): spacing scale, corners, shadows,
line height, letter spacing and the type scale. It is jsonb, so the shape grows
without a migration a field, and `parseTokens` never trusts what it reads.

**The defaults are the client's own legibility floor**, not a house opinion, so
a workspace that has configured nothing still renders something that passes it.

`lib/visual/legibility` is that floor as code: two tables — one for an image on
a fixed canvas, one for running text read on a screen — checked by arithmetic.
Type minimums scale with the canvas width, because the floor is about what a
thumbnail can resolve. Contrast is **4.5:1 for all text with no large-text
exception**, which is the client's rule and is stricter than WCAG.

The type ramp (`TYPE_UNIT`, `TYPE_BASE`, `renderedPx`) lives in
`lib/visual/design` and is used by both the artboards and the floor. Keep it
that way: a floor reading a different ramp from the one that draws is a floor
that passes a visual nobody can read.

The floor currently **reports** rather than blocks, like every other look
finding. The client's own rule is stronger ("a fail sends the visual back") —
open decision.

### The training loop

`design_signals` (migration 0035) counts what a person keeps correcting away
from the defaults, keyed on the value they corrected *to*, so a proposal can be
said back as a sentence. At `DESIGN_THRESHOLD` it becomes a card on Brand core
› Visual; a yes writes it into `core.defaults`, which is where the next piece's
design starts (`learnedTweaks`, read in `generateVisuals`). A no is kept, so the
same question does not return immediately.

This is deliberately the same arrangement as the voice half
(`voice_edit_signals` → `voice_pack_proposals`): one pattern to maintain, not
two. **Nothing changes a workspace's look without the person saying yes.**

> Note for anyone extending this: `jsonb_set` creates only the **last** element
> of its path. Writing `core.defaults.scale` when `defaults` does not exist
> silently changes nothing and still reports success. Assert on the value read
> back, never on the SQL.

## The knowledge shelf (T5)

[`lib/data/knowledge`](../src/lib/data/knowledge.ts), `knowledge_items`
(migration 0034), surfaced at **Brand core › Knowledge**. Per workspace, RLS
enabled and forced.

It is his folder, not our invention: *"what the person adds by hand... a shelf
they own"*, and *"facts/ is what is true about them, checked; knowledge/ is
what they know and want the system to know."* The columns are his card —
Title, Kind, About, Use it for, May be quoted in public — and the quotable
default is **ask**, since an item nobody cleared is one a draft must not print.

**The person writes it and the system does not.** His rule 1. There is no
model call in the data module or its actions, and a test fails the build if
one appears.

It reaches a draft as `## WHAT THEY KNOW` in the one context block (version
12), between the method and the voice — material before manner. Three rules
ride in the block itself: their views are theirs, a fact inside a note is not
a fact on file, and someone else's work is a source to name rather than text
to reuse. The last is enforced as well as stated: a `theirs` item's body is
never put in the prompt, which keeps a stranger's sentences out of a draft
more reliably than an instruction can.

What `memory/` holds beyond the shelf — the run log, the edits, the three-times
pattern and the open questions — largely exists already under other names:
`generation_logs` and `content_items.pipeline` for the log,
`voice_edit_signals` and `voice_pack_proposals` for the edits and the
proposals, which already honour "nothing changes the brain by itself".

## AI layer

[`src/lib/ai`](../src/lib/ai) — one facade for text (`generateText`,
`streamText`, `runTask`), transcription and images, provider + model chosen from
env config. Before any provider call: a per-minute limit per person and per
workspace ([`lib/ratelimit`](../src/lib/ratelimit.ts), counted in Postgres) and
the monthly hard cap. Retry policy lives once in the facade; every call,
including a stream abandoned mid-way, writes a `generation_logs` row. Tasks
(structured answers: topics, checks, rewrites, pre-fill, the 90-day plan) are a
registry in [`tasks.ts`](../src/lib/ai/tasks.ts), each with a schema, a default
template and a deterministic stand-in so every flow runs with no key. Built
providers: the stand-in and Anthropic (Claude). Visuals are templates, not image
models.

## Storage and uploads

[`src/lib/storage`](../src/lib/storage) — local disk for development, S3
(AWS S3, Supabase Storage, R2) in production. Keys are always tenant-prefixed.
Files are read through the app's own short-lived signed links, served with
nosniff, a sandboxing CSP and download-unless-image. Uploads go straight from
the browser to storage on a one-time signed PUT (exact size and type), then the
server reads them back, checks the real type from the bytes (SVGs with active
content are refused), and stores them. Small files fall back to the app's relay
when the bucket can't be reached from the browser.

## Operations

- `GET /api/health`: 200 when the database answers, 503 when it doesn't.
- Logs go to the host's console output; there is no error tracker yet.
- Migrations: `npm run db:migrate`, re-runnable, from empty, without superuser.
  Every migration has a rollback in `migrations/rollback/`; those for 0001,
  0002 and 0007 say plainly what they cannot bring back.
- Admin changes are written to `admin_audit_log` in the same transaction and
  readable in Settings › Audit log.

## Data model

The core objects from brief §03, grown during the build. Every table also
carries `tenant_id` → `tenants` (not drawn). Workspace-level rows have
`project_id IS NULL` (migration 0007): a project is one piece of work.

```mermaid
erDiagram
  tenants ||--o{ users : has
  tenants ||--o{ coach_assignments : "assigned coaches"
  tenants ||--o| tenant_usage_caps : caps
  tenants ||--o{ admin_audit_log : audit
  tenants ||--o{ brand_profiles : "one active brief"
  brand_profiles ||--o| voice_guides : "legacy voice"
  brand_profiles ||--o| visual_identities : look
  brand_profiles }o--o| voice_packs : "writes in"
  voice_packs ||--o{ voice_samples : corpus
  voice_packs ||--o{ voice_pack_versions : history
  voice_packs ||--o{ voice_pack_proposals : "coach proposals"
  voice_packs ||--o{ voice_edit_signals : "learned edits"
  connections ||--o{ voice_samples : imported
  brand_profiles ||--o{ pillars : pillars
  tenants ||--o{ offers : offers
  tenants ||--o{ assets : uploads
  tenants ||--o{ projects : "one piece each"
  projects }o--o| pillars : pillar
  projects }o--o| ideas : "started from"
  projects ||--o{ content_items : copy
  content_items ||--o{ content_generations : versions
  content_items ||--o{ image_assets : visuals
  content_items }o--o| prompt_templates : "written by"
  pillars ||--o{ content_items : tags
  pillars ||--o{ ideas : tags
  pillars ||--o{ calendar_entries : tags
  calendar_entries }o--o| projects : "started piece"
  ideas }o--o| content_items : "became"
  content_items ||--o{ generation_logs : calls
  tenants ||--o{ rate_hits : "rate limits"
  tenants ||--o{ prompt_templates : "overrides (global rows have no tenant)"
```

Columns and constraints are in [`migrations/`](../migrations), read in order.
`jobs` exists unused; `visual_identities.logo_asset_id` exists unused (visuals
use the newest uploaded logo).

## Local dev

Postgres via [`docker-compose.yml`](../docker-compose.yml) on host port **5544**
(avoids a native Postgres on 5432). See [`README`](../README.md).
