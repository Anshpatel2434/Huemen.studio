# His operating rules, against what the product actually does

**T11.** His `01-operating-rules/` holds nine rules. The task was to read them
and say which are enforced, which are not, and which we contradict. This is
that audit, and it is meant to be re-run — a rule that quietly stops being
enforced should show up here, not in a client's feed.

His own precedence, from the shelf's README: **when two rules disagree, the one
higher in his table wins. No voice rule, format card or recipe overrides
`no-fabrication.md`.**

| # | Rule | State | Where |
|---|---|---|---|
| 1 | No fabrication | **Mostly enforced** | `voice/facts`, `voice/judge` (`addedClaims`), `pipeline/ship`, `visual/infographic` |
| 2 | When a fact is missing | **Enforced (T11)** | `brand/gaps`, `pipeline/ship`, `voice/check` |
| 3 | Judgement is not measurement | **Enforced** | `voice/check` (no score), `five-questions` (`QUESTION_KIND`) |
| 4 | AI writing rules | **Partly enforced** | `voice/measure`, `voice/patterns`, `content/clean` |
| 5 | Other people | **Partly enforced (T9)** | `data/brand-core` (`namingAnswer`), context block |
| 6 | Nothing leaves without a yes | **Mostly enforced** | `pipeline/ship`, `content_items.status` |
| 7 | Load order | **Enforced** | `context/context-loader`, `brain/select` |
| — | When they ask for a change | **Enforced (T11)** | `pipeline/judge` (`canReturnAgain`, `handOver`) |
| — | No hidden persuasion | **Parked by him** | nowhere, on purpose |

---

## What T11 changed

### A gap is now a real thing (rules 1 and 2)

His marker is `[NEEDS: the year the practice started]`, and his rule is blunt:
*"A draft handed over with a gap still showing is a correct draft. A draft with
the gap smoothed shut is not."*

Before T11 this was a **live contradiction**, and a new one: T9 had just taught
the context block to instruct the model to write `[NEEDS: …]`, while the only
placeholder detector in the app matched `[placeholder]`, `[review]`, `[tbd]`
and `[tbc]`. A gap written exactly as he asks for it was invisible to every
check and would have shipped.

`lib/brand/gaps` now reads his marker, and `[CONFIRM: …]` with it — the
permission gap his who-may-be-named rule puts in a draft in place of a name.

What it deliberately does **not** do: strip the marker, rewrite the line, or
fail the voice gate. A gap is reported as a *note*, because the draft is
correct. What it blocks is the **yes** — `pipeline/ship` holds a piece with an
open gap, which is his "marked as not ready to publish" landing exactly where
his nothing-leaves-without-a-yes rule puts the decision.

His six ways out of an unsupportable line are carried in `SIX_WAYS`, in his
order, and the system offers them without choosing.

### Each check says which it is (rule 3)

*"A check is either measured or read. Each Judge check says which it is."*

The gate (`voice/check`) is the measured half and returns counts, no score —
the `87` was removed on 14 December. The five questions are the read half, and
all five are now labelled `read`, with one line above them saying so. The
distinction has teeth for the person: a "no" from the five is a judgement they
may overrule; "413 characters, LinkedIn stops at 3,000" is not.

The look check was audited and is clean — every finding is a measurement
(contrast ratio, palette membership, rendered px, word count, fit), so its
number is a measurement composite and not an opinion wearing one.

### Twice, then the person

*"Two rounds is normal. More means the request was wrong."*

`RETURN_LIMIT`, `canReturnAgain` and `handOver` were written in T4 and **called
by nothing**. They are now wired into `pipeline/judge`, which counts prior
failed rounds off the piece's own pipeline record — so the count survives a
reload, another tab, or someone else picking the piece up. On the third, the
person gets his three lines (built on, assumed, missing) and is told to re-read
the brief rather than handed the same list again.

---

## What is still not enforced

**AI writing rules, Layer 4 (rule 4).** Layers 1–3 — the em dash, his word
list, his phrase list — are covered. His **shapes** are not: the rule of three
on repeat, even paragraphs, the summary ending, the hedge pile, the sweeping
opener, the self-answered question, the quotable last line, the widener, and a
dozen more. These "survive a word search", which is exactly why he lists them
separately, and why nothing in a word-list check will ever catch them. They
would need either a dedicated pass or an addition to the judge's reading.

Also missing from rule 4: the **swap test** (change the name to someone else in
their field; if it still works, it is generic), and his "whose text is it"
distinction — we do not yet separate text the system wrote, where every hit is
rewritten, from text the person wrote, where a hit is shown and left to them.

**Other people (rule 5).** T9 gave us who-may-be-named, which is the load-
bearing half and the one the Judge reads. Not enforced: *"a quotation is exact
or it is not a quotation"*, his rule against cutting a remark to its pleased
half, and his rule against joining two people's words into one voice.

**No fabrication (rule 1), the first draft.** Grounding is checked on a
rewrite and at ship. A first draft is not fact-passed before it reaches the
person. His rule asks for a pass that reads the piece once looking only at
facts, tracing each one.

---

## What we do not enforce on purpose

**No hidden persuasion.** His own note on the file, 6 December 2026:

> Asked whether to keep this rule, he said: "we'll test it before we add it,
> ignore it for now." Recorded as: the decision is parked.

So it is not implemented, and that is the correct state — not an oversight.
If anyone implements it later it should be because he unparked it, not because
a future reader of the shelf assumed a draft rule was a settled one. The
rule's own status line still says `draft`.

---

## Re-running this audit

`tests/operating-rules.test.ts` pins the rules that are enforced, against his
files on disk — the assertions quote his wording, so a rule that is reworded
upstream shows up as a failing test rather than as a silent divergence.
