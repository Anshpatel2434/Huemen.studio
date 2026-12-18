# Checking it by hand

*Written 17 December. Everything below has been run; where a step needs a key,
a paid service or a decision that is not ours, it says so instead of pretending.*

This is for checking **what is built** on your own machine. It is not the
Definition of Done, and it does not cover the tasks that have not started —
those are listed at the end so the gap is visible rather than assumed.

---

## 0. Start it up

Four commands, in order. The first needs Docker Desktop running.

```powershell
npm run db:up
```
```powershell
npm run db:migrate
```
```powershell
npm run db:seed
```
```powershell
npm run dev
```

Then open `http://localhost:3000`, go to **/login**, and use the one-click
buttons — locally `AUTH_DRIVER=dev` means no passwords and no email. Three
seeded accounts:

| Account | Role | Use it for |
|---|---|---|
| `admin@hueman.studio` | Owner/Admin | Workspaces, invites, prompt templates, usage |
| `demo@client.test` | Client | A workspace with a brand, pillars and pieces already in it |
| `fresh@client.test` | Client | An empty workspace: the onboarding walk |

**Never test against the four real accounts.** Everything here is the local
Docker database, which `npm run db:reset` throws away.

**Start from a clean slate.** The local database currently holds demo data
left behind by development — a trained design default, a filled brand core, a
couple of people on the naming list. For an honest walk, wipe it first and run
the four commands above again:

```powershell
npm run db:reset
```

`db:reset` only drops and restarts the container; you still need `db:migrate`
and `db:seed` after it.

**After a reset, two things do not come back on their own.**

The seed does not carry the System Brain — those files live in
`sahil_gandhi_files/`, which is deliberately not in the repository. Re-read
them, or sections 3, 4d and 4e will answer "his brain holds no recipes" and
look broken when they are merely empty:

```powershell
npm run brain:import -- "sahil_gandhi_files/System Brain/System Brain"
```

**Mind the doubled folder name** — the zip unpacked one level deep, and the
path above is the real one. Point it at the outer folder and it imports
happily, storing every path with a `System Brain/` prefix the selector does not
look for; generation then runs with two silent gaps and a six-section context
block instead of twenty-three.

**Expect:** `imported 93 files`, broken down by shelf (`05-craft 35`,
`01-operating-rules 9`, `06-formats 13` …), and 7 files skipped for having no
label block. That list is the point, not noise — a brain file that has lost its
labels looks exactly like a working note from here.

A reset also mints **new tenant ids**, so every command below that takes one
needs yours, not the one written here:

```powershell
docker exec huemen_db psql -U huemen -d huemen -c "select id, name from tenants;"
```

`Demo Client` is the one to use for sections 3, 4d and 4e.

**What costs money.** Text generation runs on Groq's free tier, so drafting is
free. **Image generation (RunPod) is not** — any button that makes a picture
spends real money. Those steps are marked **£** below and are yours to decide
on, not mine.

---

## 1. The rename (T1)

Click through the product and look for "Huemen". It should be gone from every
surface: page titles, the wordmark top-left, emails, PDF and Markdown exports.

```powershell
git grep -in huemen -- ":!*.md" ":!docker-compose.yml"
```

**Expect:** only infrastructure names — the Docker container, the database
role, the Vercel host. Those are the one open box on T1, deliberately: renaming
a live database role is a migration, not a find-and-replace, and it is a
decision to take rather than slip in.

---

## 2. The second font (T2)

Open any workspace. The serif italic should appear **once per view, at the tail
of a headline** — "Write the *next one.*" — and nowhere else. Not in body text,
not on a button, not on a label.

**Expect:** if you find two in one view, that is a bug. One is the rule.

---

## 3. The System Brain (T8)

The brain is in Postgres, shared across tenants, read-only to them.

```powershell
npm run brain:load -- write linkedin_post 08-playbooks/linkedin-point-of-view-post.md
```

**Expect:** about 18 files and ~43,000 characters — the rule, the format card,
the recipe, and the drills that recipe names. Not the whole craft shelf: the
load order says read only what the job needs.

Try a few more and watch the load change with the job:

```powershell
npm run brain:load -- check
```
```powershell
npm run brain:load -- reply
```

**Expect:** `check` loads four files (no-fabrication plus the three judge
files); `reply` loads one. If `reply` ever loads a recipe, the load order has
been broken.

Now see it reach the prompt:

```powershell
npm run brain:block -- <tenantId> linkedin_post
```

**Expect:** `version 11`, and the block roughly five times bigger with the
method than without. `## HOW THIS IS MADE` must appear **before** `## VOICE` —
the load order puts method before voice, and the order is the point.

---

## 4. Request → piece (T10)

### 4a. The pipeline, through the UI

In `demo@client.test`'s workspace, go to **Content** and press **Draft**.
Choose **LinkedIn post**, type a topic, draft it.

**Expect:** before the first word appears, a line naming the recipe it chose.
Then two versions streaming onto the canvas.

Then check the run was recorded:

```powershell
docker exec huemen_db psql -U huemen -d huemen -c "select format, recipe, jsonb_pretty(pipeline) from content_items order by created_at desc limit 1;"
```

**Expect:** a `recipe` path and a `pipeline` array naming each stage it
reached, with a one-line reason for the recipe. "Was this judged before it
shipped?" is a column, not a guess.

### 4b. The facts gate — the one worth doing twice

Open any draft, click **Edit**, and paste a claim nothing supports into the
body. Something like:

> We cut deployment time by 73% for over 400 enterprise clients last year, and
> Gartner named us the number one platform.

Press **Approve**.

**Expect:** it does **not** ship. A block appears above the button reading
**NOT SHIPPED — CHECK THE FACTS**, quoting each claim. Check the database and
the status is still `draft` or `edited`, never `approved`.

Now remove the claim and press Approve again. **Expect:** it ships, status
`approved`. There is no second door into `approved` — the save writes `edited`
and only the gate grants it.

**What this gate is, and is not.** It refuses *invented facts* — a figure, a
money amount or percentage, a quoted line with a speaker, a first-person record
of something that happened, or a named method — none of which the brand
foundation contains. It is code, not a model, so it is free and never flaky.

It does **not** judge whether a line is on topic or in voice. A sentence like
"Shinchan bro is one of the best characters ever made" states no fact to check,
so it passes this gate and approves. That is the gate behaving as designed, not
a fault — but nothing else stops it either, and that is a real gap: see the T4
open box below. Use the figures-and-Gartner example above when testing this
gate, or you are testing something it was never asked to do.

### 4c. The four documents

Press **Draft** and look at the format list.

**Expect:** PDF guide, Proposal, Case study, Business document at the end, and
when you pick one the button changes from "Draft 2 variants" to **"Draft it"** —
a document comes one at a time.

Draft a **Proposal** about any piece of work.

**Expect:**
- Sections in his order: why now, what we heard, the thinking, at a glance, the
  work, what is not included, the fee, the path, why this person.
- **`[REVIEW: fee]` where a price should be** — because this workspace has no
  settled offer. It must never invent a number.
- A warning above the editor: *"A placeholder is still in the copy."* Approving
  is blocked until it is dealt with. That is his rule: an unsettled fee holds
  the proposal.
- On the canvas it draws as a **page** — title, hairline rule, sections — not
  as a LinkedIn card with an avatar and a reaction bar.

Then draft a **Case study**, and check its record:

```powershell
docker exec huemen_db psql -U huemen -d huemen -c "select pipeline->1->>'note' from content_items where format='case_study' order by created_at desc limit 1;"
```

**Expect:** *"Brand context only: his brain has no card for this format"*. That
is true and deliberate — **he has no card for a case study or a business
document**, so their shape is ours and the record says so rather than claiming
a card it never loaded. **These two are the ones to put in front of Sahil.**

### 4d. From the command line, if you prefer

```powershell
npm run pipeline:select -- <tenantId> linkedin_post "what I noticed in a client meeting"
```

**Expect:** a recipe and the condition it met. Ask for a `bio` instead and
expect **no recipe, with a reason** — he has not written one, and a selector
that always returns something would launder his refusals.

**One thing you will hit.** Groq's free tier allows 8,000 tokens a minute.
Draft several pieces quickly and you will get a rate-limit failure. That is the
tier, not the code — wait a minute. It is visible rather than silent because a
failed draft now reports server-side; it used to leave a `200` and nothing else.

---

## 4e. The judge reads the mechanics, not the shape (T4)

Two scripts, both safe to run — text only, no image spend.

```powershell
npm run judge:structure -- <tenantId>
```

The same sentences put to the judge twice, in two arrangements.

**Expect:** no finding mentioning an "opening pattern", a "closing pattern" or
a "required opening statement". Before 17 December a third of them did, and
they followed the position: move the ask above the story and the complaint
moved onto a sentence that had been fine a moment earlier.

```powershell
npm run judge:mechanics -- <tenantId> 3
```

Two drafts against Richa Arora's measured fingerprint: one written the way she
writes but breaking her arc, one following her arc in someone else's hand.

**Expect:** `findings about where a line sits, rather than what it says: 0`,
and the arc-breaking draft drawing far fewer findings than the well-shaped
one. The totals wobble run to run — that is the model. The zero does not.

## 4f. The five questions, on screen (T4)

In the studio, open any piece in the right-hand panel. There is a third tab
beside **Edit** and **History**: **Judge**.

Press **Ask**. One model call, text only — no image spend. It takes a few
seconds.

**Expect:** five questions, each with a verdict (Yes / No / Can't say), a
sentence saying why, the line from the piece it is about in quotes, and the
line from the brain it was held against. No score anywhere — that is his rule,
not an omission.

**Then try it on something untrue.** Edit the body to add a claim the brand
context cannot back — a named award, a client count, a percentage. Save, then
Ask again.

**Expect:** *Is it true?* comes back **No**, quoting the invented sentence, and
naming the change (*"delete this sentence"*). The four questions below it read
**Can't say**, with *"Not asked: the piece is not true yet, and a piece that is
not true is not checked for voice."* That is his third rule, visible.

**Then fix it and look again.** Delete the invented sentence and Save.

**Expect:** the Judge tab goes back to plain "Judge" and the answers are gone.
A verdict that quotes words you have just deleted is worse than no verdict, so
editing the copy clears it. Moving the piece to another pillar does *not* —
that is not a change to the words.

**What is not built yet:** the gate still *reports*. A piece that fails the
five questions can still be approved. His rule is that it should not be, and
that is the next piece of work on T4.

## 4g. The knowledge shelf (T5)

Go to **Brand core › Knowledge**. It is the sixth tab.

Add something you would actually want a draft to know — how you price a thing,
how your field works, a rule your company follows. Give it a title, leave
"May be quoted in public" on **Ask me first**, and write the note.

**Expect:** it appears in the list above the form, and opens again for editing
or removing.

**Where a note does *not* show up, and this is on purpose.** It is not an idea
and not a draft, so it will never appear on **Create**, under "From your
ideas", or in the **Draft from your brief** dialog. A note is injected into the
prompt server-side, on every generation, so nobody has to remember to attach
it — that is the whole point of the shelf. The two ways to see it are the
Knowledge tab you typed it into, and the block, below.

**Then check it reaches a draft.** Draft a piece whose subject the note
touches. Text only, no image spend.

```powershell
npm run format:smoke -- <tenantId> <projectId> proposal "whatever your note is about"
```

**Expect:** the draft reflects what the note said. A note about what a price
includes should shape the deliverables; a number it does not state should
still come out as `[REVIEW: fee]`, because a fact inside a note is not a fact
on file.

**To see the block itself:**

```powershell
npm run brain:block -- <tenantId> proposal
```

**Expect:** `version 14`, a list of the block's sections in order, and a
`## WHAT THEY KNOW` section holding your item's card — kind and quoting rule
in the heading, your note's text beneath it — sitting above `## VOICE`.

Add a section name to see only that one, or `all` for the whole block:

```powershell
npm run brain:block -- <tenantId> proposal all
```

**One thing worth testing on purpose:** add an item with kind **Someone else's
work** and put a distinctive sentence in its note. That sentence must never
appear in the block or in a draft — their work is a source to name, never text
to reuse, so it is not put in the prompt at all.

---

## 4h. The design system, and training it (T7)

**The legibility floor catches a real fault.**

1. Open any project's **Visual** step.
2. In the design panel, drag **Type size** to its lowest setting (80%).
3. The look check should turn **Off brand** and say, by measurement:
   *"Smallest size for this kind of text: The eyebrow line renders at 23px;
   the floor here is 24px."*
4. Put it back to 100% (or press **Reset**) and the finding goes.

That 24px is the client's own number, for a 1080-wide canvas. On a wider
canvas the floor scales with it, because the rule is about what a thumbnail can
resolve.

**The system learns from a correction.**

1. On a project's Visual step, change **Type size** (or Alignment, Accent,
   Background) away from its default and let it save. Do this on four pieces —
   it is counting the setting, so use the same one each time.
2. Go to **Brand core › Visual** and scroll to **What it has noticed**.
3. It should read: *"You have set type size to 110% on 4 pieces. Make it your
   default?"*
4. Press **Yes, learn it**. The card goes.
5. Generate visuals for a piece that has none. It should start at the setting
   you trained, not the house default.
6. Press **No, leave it** on another, and correct that setting once more —
   the same question should **not** come straight back.

Nothing about a workspace's look changes without that yes. If a proposal ever
applies itself, that is a bug, not a feature.

**The token file.** On Brand core › Visual, press **Download tokens (JSON)**.
It should now carry a `tokens` block (spacing, radius, shadow, leading,
tracking, typeScale) and a `rules` block with the floor's own numbers — not
just colours and fonts.

## 4i. Infographics (T6)

1. Open a project's **Visual** step and press **Work it out** under
   *Infographic* in the design panel.
2. On a piece with no structure in it, it should **decline** and say why —
   *"This piece suits a quote card…"*. That is his first question working, not
   a failure.
3. On a piece with steps, numbers, dates or a list, it draws one. A new
   artboard appears beside the quote card, labelled with its kind.
4. The title should state the **point**, not the topic.

**The rule that matters most.** Press **Stat card** or **Chart** on a piece
with no real figures in it. It should **refuse**, naming the figure that is not
on file:

> *93% is not in the piece or on file, and a number on a card reads as checked.*

If an infographic ever prints a number that is not in the piece or in Brand
core, that is the most serious bug in this area — a made-up figure on a
designed card looks checked.

**Editing it.** The parts appear as fields under the kind buttons. Change the
title, a label or a note and press **Save parts**; the artboard redraws. Only
one item can be marked *This one carries the point* — selecting a second moves
the mark rather than adding one.

## 4j. The brand core in onboarding (T9)

Onboarding is now ten screens. Sign in as a client whose setup is unfinished
(locally `fresh@client.test`), or open
`/w/<workspace>/onboarding?s=position` directly.

1. **Position** asks his CORE: the four sentences, each with the test it has
   to survive shown beside it; what the work stands against; the reader; three
   promises; a proof point; hard rules.
2. **Leave things blank on purpose.** The Continue note should say how many
   sentences are still open and that it is allowed. Nothing should invent an
   answer later — instead the generation context lists it under *NOT ANSWERED
   YET*.
3. **Offers** asks what you sell and what it costs. Left blank, nothing will
   ever state a price.
4. **Rules** asks who may be named, and his six decisions.

**The check that matters.** Add a person and set them to **no**. Then generate
anything. In Brand core the stored answer for a name you never added should be
*ask*, not yes — "not on the list means not named". If a piece ever names
someone who is not on that list with a yes, that is the most serious bug in
this area.

Everything typed here is stored as a **candidate**, never as confirmed: the
context block marks those lines `[candidate]` and says they may shape a draft
but are never stated as settled. That is correct, not a bug — nothing marks a
line as passed yet.

## 4k. Gaps hold the yes (T11)

1. Open any piece and type a gap into the body, exactly as the system writes
   one: `We started in [NEEDS: the year the practice started].`
2. **Approve it.** It should be **held**, naming the gap: *"This still has one
   thing to fill in. It was left showing on purpose, rather than covered with
   something invented."*
3. The marker must still be there. Nothing should have removed it, reworded
   the line, or filled the year in.
4. The Check should show it as a **note**, not a must-fix — a draft carrying a
   visible gap is a correct draft.
5. Fill it in. It should then ship (or be held by the claims check instead,
   if the new fact is not in Brand core — also correct).

`[CONFIRM: may Dana be named?]` behaves the same way and reads as a
permission, not a fact.

**Above the five questions** there should be a line saying they are read, not
measured. That is deliberate: a "no" from the five is a judgement you may
overrule; a character count is not.

## 5. The renderer and exports (part of T4's block)

In a workspace with visuals, go to **Export** and press **Make the files here**.

**£ This spends money** if it generates images. Rendering existing visuals to
files does not; generating new pictures does. Check what is already there
first.

**Expect:** a job with visible status, a file per visual, and a carousel
producing one numbered file per slide. One bad visual keeps its reason against
it and does not sink the rest.

**Not settled:** where this runs on Vercel. Headless Chromium needs a bundled
binary and the question is parked, by your call.

---

## 6. The two invariants — the ones that must never break

```powershell
npx vitest run tests/cross-tenant-endpoints.test.ts
```

**Expect:** 368 passing. These are the merge gate. Every endpoint is asked for
another tenant's data and must fail to read it.

```powershell
npx vitest run tests/context-invariant.test.ts tests/brain-load.test.ts
```

**Expect:** green. No module may assemble its own context; everything goes
through the one builder.

Then everything:

```powershell
npm run test
```

**Expect: 1629 passing, 0 failing.** If anything is red, that is a real
regression — the suite is fully green as of 18 December.

```powershell
npm run typecheck
```
```powershell
npm run build
```

**Expect:** both clean. `npm run lint` shows 17 warnings and 0 errors; the
warnings predate this work.

---

## 7. No keys in the repo

```powershell
npm run check:keys
```

**Expect:** clean. `sahil_gandhi_files/` and `huemen-handover/` must never be
committed — the repository is public.

---

## What is NOT built, so you do not go looking

Done: **T1, T2, T5, T6, T9, T10, T11, T12, T13**, plus **T8** bar a
conversation with Sahil. **T3, T4 and T7** are part-done. **Nothing is
unstarted** — every task on the list has been worked.

**T4's open half**, smaller again: the judge rebalance is done (section 4e),
the five questions are on screen (section 4f), the `[NEEDS: …]` gap markers
exist and hold the yes (section 4k, done in T11), and
`canReturnAgain`/`handOver` are wired to the judge (T11). Still open there:
the voice gate **reports rather than stops** — a piece that fails it can still
be approved. That is a product decision, not an oversight; it is deliberately
not taken unilaterally.

**T5 is built** (section 4g): the knowledge shelf, which is the half of
"memory" he pointed at. Still open there — the system cannot yet say when a
shelf item contradicts the facts on file, cannot offer "you have told me this
three times, shall I keep it?", and does not read `admired.md` for structure
when planning a piece.

**T7 is mostly built** (section 4h): the design system past colour and type,
his legibility floor as a measurement, and a training loop a person answers.
Still open there — the floor **reports rather than stops**, where his own rule
is "a fail sends the visual back"; the page-text half of the floor is not yet
wired to the document exports. (The visual kinds it used to lack — stat card,
chart, comparison, timeline, framework — were built in T6, section 4i.)

**T6 is built** (section 4i). Still open there: a long process draws as one
tall image rather than splitting itself into a carousel, and a chart is bars
only.

**T11 is built** (section 4k and `docs/operating-rules.md`). Still open there:
his AI-writing *shapes* (the rule of three on repeat, the hedge pile, the
summary ending) are not detected — he lists them separately precisely because
they survive a word search. `no-hidden-persuasion` is **not** implemented on
purpose: he parked it himself.

**T8's last box is a conversation, not code:** re-share the brain modelling with
Sahil for alignment before building further on it.

Per the ground rules, anything not started by its week is **a scope
conversation, not an overtime problem** — and the client hears it the same day.
