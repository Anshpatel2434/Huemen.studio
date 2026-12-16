# For Sahil — what needs saying

One place for everything that came out of reading his brain files and doing this
work: the questions only he can answer, the places where his architecture and
ours disagree, and the things he should simply know.

Kept current as work proceeds. Dated so he can see what is new.

**How to read the flags:** **ASK** needs an answer before we can build.
**TELL** needs no answer, he should just know. **OURS** is work he is waiting
on from us.

---

## Needs an answer before we build

### 1. ASK · Does the lean load replace our single context block?
*Raised 14 December. Blocks T8 and T10.*

`01-operating-rules/load-order.md` says **"Read only what the job needs. A lean
load writes better than a full one."** A short reply loads `CORE.md`, the
channel's context block and `voice/red-pen`, and nothing else.

Our build has one rule it is constructed around: one function assembles the
brand context, every model call gets all of it, and no module may assemble its
own. It exists to stop two features describing the same brand two different
ways, which is how voice drifts.

**What we propose:** keep the single door, give it his load list. One loader,
still the only thing allowed to assemble context, but taking a named list per
job instead of returning everything. `CORE.md` and `no-fabrication` always.

**What we need:** confirmation that this is what he meant, and whether the load
lists are final enough to code against.

**Answered 16 December — a hybrid.** The load is mixed: the company/brand
context plus the job the person is doing. So our single door stays and takes a
per-job list on top of an always-loaded core, which is what we proposed.

One smaller thing still open, not a blocker: whether the load lists in his files
are settled enough to code against, or whether we should treat them as a first
cut and expect them to move.

### 2. ASK · Does the brain stay as files, or move into the database?
*Raised 14 December.*

We can read the folders as they are. The label block on each file is already a
schema, and `Status: draft | tested | live | retired` could control what the
product is allowed to load. We would rather parse the files and leave them as
the source of truth so he keeps editing in a folder.

The alternative is importing them into Postgres, which makes them queryable and
per-tenant but takes them out of his hands.

**Answered 16 December — the database, always.** The brain is imported into
Postgres rather than read from the folder.

**Consequence he needs to hear:** this takes the files out of his hands. Editing
a markdown file in a folder stops being how the brain changes. So the build owes
him one of: an importer he can re-run when he edits the folder, or an editor in
the admin UI. Until one exists, only a developer can change the brain. We will
build the importer, because it keeps his folder as where he writes.

### 3. ASK · Who writes?
*Raised 14 December.*

Groq is free and adequate. Claude is a one-line config change and costs money.
Nothing else in the product changes either way. His call.

**Answered 16 December — Claude, for now.** It is a one-line config change,
already built and switched off. It costs money per generation, so the free tier
stops being the ceiling and the bill becomes the ceiling instead.

Worth knowing: Groq's free tier is about 8,000 tokens a minute across the whole
deploy. Fine for him and a first client, not fine for a cohort.

### 4. ASK · Three format scope mismatches
*Raised 14 December. From `docs/format-map.md`.*

Not naming differences. Each changes what we build.

| | His card | Ours |
|---|---|---|
| Newsletter | a whole **issue** | one **section** of one |
| Talk | the whole talk, deck, spoken pitch, piece to camera | the **abstract** only |
| LinkedIn | the whole **profile**: photo, banner, headline, About | the **bio** text |

### 5. ASK · The serif, and whether it stays
*Raised 14 December. T2.*

He said the second font reads as a stray. Reading all twenty-four uses, a rule
was already being followed and had never been written down: **the serif closes a
headline** — the words that say what is different. Every use fits it, so nothing
needed changing; the rule is now written into the code instead.

His own words were that he is okay with us playing with one foot and that the
font is the foot we chose, so we committed to it rather than dropping it.
Removing it instead is one line. His call, and no hard feelings either way.

### 6. ASK · Does "cannot judge" block a piece, or just get reported?
*Raised 14 December. T4.*

The Judge may answer "cannot judge" — no samples for the platform, no facts on
file. His file says it is a valid answer and should be said rather than guessed
at, but not what the product then does with it.

We built it as **not a fail**: the piece is not blocked, and the person is told
in the hand-over's third line what could not be judged and why. The alternative
is treating it as a hold.

Our reasoning: a new client has no samples, so on day one "theirs" is always
"cannot judge", and blocking on it would mean nobody can publish until they have
uploaded five pieces. Easy to change if he disagrees.

**Answered 16 December — confirmed non-blocking, with two additions.** A piece
is never held on "cannot judge". Instead:

1. **Ask for the past material.** When "theirs" cannot be judged because there
   are no samples, the product asks them to upload past pieces, and says that is
   why. This turns a dead verdict into the one action that fixes it.
2. **Then ask them.** If they have not uploaded anything, they are asked whether
   they want to post it anyway, and that is their decision to make.

So the verdict never decides; it either asks for what would let it decide, or
hands the decision to the person. The one thing it must not do is go quiet.

### 7. ASK · Where do returns get counted?
*Raised 14 December. T4.*

"Twice, then the person" needs somewhere to count returns for a piece. It is
written and tested; it is wired to nothing, because the count has to live
somewhere and that is a schema decision tangled with `history/`, which we also
do not keep yet.

Does a return count reset when the person edits the piece themselves? We think
yes — their edit is not one of the Judge's two tries — but that is his call.

**Held 16 December.** Deliberately left open. "Twice, then the person" stays
built, tested and wired to nothing until the count has somewhere to live, which
is a schema decision that follows the brain moving into Postgres (item 2) rather
than preceding it. Nothing else waits on this.

---

## Things he should know

### 8. TELL · His own LinkedIn finding is confirmed
*14 December.*

His build log entry 11 says LinkedIn posting cannot run unattended and LinkedIn
cannot be read through its connection. We found the same independently. Our
LinkedIn posts capability is behind a flag that is off by default for that
reason. Treat LinkedIn automation as needing a partnership, not a sprint.

### 9. TELL · The brand is spelled Hueman
*14 December. T1, done.*

Renamed throughout. The database, its volume and the storage bucket keep the old
spelling deliberately, because renaming those orphans the local database and the
stored files. Nothing a client sees says Huemen.

### 10. TELL · We render in the browser, not on a server
*14 December. In `docs/for-sahil-how-the-product-works.md`.*

Visuals are HTML and CSS from his palette and type, with real text, which is
what `how-visuals-are-made.md` specifies. But the renderer is the person's own
browser, from what is on screen. Consequences: ten slides are consistent only
because one template made them, nothing can be rendered without someone having
the page open, and the legibility floor can be checked in the page but not on
the final file.

### 11. TELL · Seven of our formats are not in his library
*14 December.*

`hook_set`, `ig_caption`, `x_post`, `threads_post`, and three reply formats
(LinkedIn comment, WhatsApp, Slack). We will write them as cards in his format
and hand them over, so his library covers short form and replies rather than us
keeping a private second library.

---

### 12. TELL · The check no longer gives a score
*14 December. T4.*

He was right on the call, and his own `judgement-is-not-measurement.md` says why:
"a read check never returns a number that looks measured", and under Never,
"give a score nobody measured".

Ours gave `100/100 · On brand`. The findings under it were real counts — three
exclamation marks in a voice that uses none, 47 words a sentence against a range
of 12 to 22 — but the number over them was arithmetic, and the three bands were
that number with three values.

It is now pass or fail with the counted findings behind it, and no middle band,
because a middle band is a score again. The five questions are built underneath,
each needing a quote from the piece and a line from the brain, and code throws
out any answer whose quote is not really in the piece.

One thing he may want to know we kept: the check still **never blocks
publishing**. It decides what the screen leads with. It is their brand.

---

## What he is waiting on from us

### 13. OURS · The renderer
His `how-visuals-are-made.md` says *"the team builds this once."* It is the
single highest-value thing on our side: the infographic work and anything
batched or scheduled both depend on it.

### 14. OURS · The scheduler
Build log entry 9: fourteen automations, *"the team builds the scheduler."*
Not started.

### 15. OURS · The other ten connections
Build log entry 6: sixteen mapped, forty-three scenarios, *"nothing is wired
up."* Six exist, all read-only.

### 16. OURS · The four answers
Done, 14 December — `docs/for-sahil-how-the-product-works.md`.
