# Where we are — and what we need from you

14 December 2026. Covers everything from the 7 December call and the four
questions at the end of your build log.

---

## What you asked for

| | What you asked | Where it is |
|---|---|---|
| 1 | Spell the brand Hueman, not Huemen | **Done** |
| 2 | The second font earns its place or goes | **Done** — it had a rule nobody had written down: it closes a headline, the words that say what is different. Written down now. One line to remove it instead, if you would rather |
| 3 | The check should stop marking homework | **Done** — no more score out of a hundred, no three bands. Pass or fail, with the counted findings behind it. Your five questions are built underneath |
| 4 | Your format cards mapped against ours | **Done** — [the map](format-map.md). One library, not two: your cards own the craft, our table shrinks to channel and frame |
| 5 | The four answers for your build log | **Done** — [here](for-sahil-how-the-product-works.md) |
| 6 | Declutter the UI | **Next.** We have a nine-screen review from 1 November that was parked pending your word. Your call gave it |
| 7 | A trainable design system | **Half can start.** The schema (spacing, corners, shadows, line height, letter spacing, components, assets) is specified by your own design-system readme. The learning half waits on question 2 below |
| 8 | Infographics | **Waiting on the renderer** — see below. Your `infographic.md` specifies the rest completely |
| 9 | Memory that persists | **Waiting on question 2** |
| 10 | Your operating rules as product rules | **Mostly can start.** Nine of the ten; `load-order` waits on question 1 |
| 11 | The System Brain wired in | **Waiting on questions 1 and 2** |
| 12 | Onboarding builds the whole core | After 7 and 11 |
| 13 | Request → piece as one named pipeline | After 11 |

## What you are waiting on from us

Named in your build log as ours, and not started:

- **The renderer.** Your `how-visuals-are-made.md` says the team builds this
  once. Today we render in the person's own browser from what is on screen,
  which means nothing can be rendered unattended and the infographic work cannot
  land. **This is what we are starting on.**
- **The scheduler**, for the fourteen automations.
- **The other ten connections.** Six exist, all read-only.

---

## What we need from you

Seven things. The first two are the ones that block real work.

**1. Does your lean load replace our single context block?**
`load-order.md` says to read only what the job needs. Our build has one rule it
is constructed around: one function assembles the brand context and every model
call gets all of it, so two features can never describe the same brand two
different ways.

We think the answer is yours with ours underneath — one loader, still the only
thing allowed to assemble context, but taking your load list per job instead of
returning everything. We need to know that is what you meant, and whether the
load lists are final enough to build against.
*Blocks: the System Brain, the pipeline, and part of the operating rules.*

**2. Does the brain stay as files, or move into the database?**
We can read the folders as they are. The label block on each file is already a
schema, and `Status: draft | tested | live | retired` could decide what the
product is allowed to load. We would rather parse the files and leave them as
your source of truth, so you keep editing in a folder.
*Blocks: the System Brain, memory, the learning half of the design system.*

**3. Who writes?** Groq is free and adequate; Claude is a one-line change and
costs money. Nothing else in the product changes either way. Worth knowing:
Groq's free tier is about three generations a minute across everyone using the
deploy at once. Fine for you and a first client, not for a cohort.

**4. Three of your format cards are a different size from ours.** Not naming
differences — each changes what we build. Your newsletter is a whole issue, ours
is one section. Your talk is the talk, deck, spoken pitch and piece to camera;
ours is the abstract. Your LinkedIn card is the whole profile; ours is the bio.

**5. The serif.** You said it reads as a stray. We found it was already
following a rule and committed to it rather than dropping it, because you said
you were fine with us playing with one foot and the font is the foot we chose.
Removing it is one line. Your call.

**6. When the Judge says "cannot judge", does that hold a piece?** We built it as
not a fail: the piece is not blocked, and the person is told what could not be
judged. Our reasoning is that a new client has no samples, so "is it theirs?"
is always "cannot judge" on day one, and holding on that means nobody publishes
until they have uploaded five pieces.

**7. Where do returns get counted, and does a person's own edit reset them?**
"Twice, then the person" is built and tested but wired to nothing, because the
count has to live somewhere. We think a person's own edit should not count as
one of the Judge's two tries.

---

## Two things worth knowing

**Your LinkedIn finding is confirmed.** We found the same independently:
posting cannot run unattended, and a member's own posts cannot be read back
through the connection. Treat LinkedIn automation as needing a partnership, not
a sprint. Our LinkedIn capability is behind a flag that is off by default.

**We were wrong about visuals, and your file corrected us.** We had read "the
visual is very weak" as needing a better image model. Your
`how-visuals-are-made.md` says visuals are written as code and rendered, never
generated as pictures, and a picture model is optional and banned for words,
logos, numbers and charts. Our HTML-and-CSS artboards were already right. What
was missing is the design system and the infographics — and the renderer.
