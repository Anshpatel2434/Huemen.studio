# How the product works — the four answers

For Sahil. Answers the four questions in `00-planning/build-log.md` under
"Needed from outside":

> **From the developers:** how the product loads these files, which model
> writes, what it can connect to, how it renders visuals.

Written 14 December 2026, against the live deploy. Where something is not built,
it says so plainly rather than describing what is planned.

---

## 1. How the product loads these files

**Today it does not load them.** There is no reader for the brain folders. What
exists is a different shape, and the difference matters for your load-order
rule, so here it is honestly.

The product keeps a person's brand in Postgres, not in markdown:
`brand_profiles`, `voice_packs`, `visual_identities`, `pillars`, `offers`,
`content_items`, `generation_logs`. One function turns those rows into a single
block of text, and **every model call gets the whole block**. It is versioned,
and it is the one rule the codebase is built around — no module is allowed to
assemble context of its own.

That is the opposite of `load-order.md`:

> "Read only what the job needs. A lean load writes better than a full one."

Both of us had a reason. Ours was to stop the same brand being described two
different ways by two different features, which is how voice drifts. Yours is
that a lean load writes better, and a short reply has no business carrying the
whole brain.

**These are compatible, and we think the answer is yours with ours underneath:**
one loader, still the only thing allowed to assemble context, but taking a
*load list* per job rather than returning everything. `CORE.md` and
`no-fabrication` always; the rest named by the recipe. We keep the single door;
you get the lean load.

**What we need from you to build it:** confirmation that this is what you meant,
and whether the load lists in `load-order.md` are final enough to code against.

**On the files themselves:** we can read the folders as they are — markdown with
the label block on top — and we would rather do that than ask you to put them in
a database. The label block (`Kind`, `Use when`, `Needs from the Personal
Brain`, `Produces`, `Leads to`, `Status`) is already a schema; we would parse
it, index it, and keep the files as the source of truth so you can keep editing
them in a folder. `Status: draft | tested | live | retired` would control what
the product is allowed to load.

---

## 2. Which model writes

Configuration, not code. Every model is an environment variable; the feature
code never names one.

| Job | Live today | Notes |
|---|---|---|
| Writing | **Groq**, `openai/gpt-oss-120b` | A cheap route, `gpt-oss-20b`, for short jobs |
| Reading an image | `qwen/qwen3.8-27b` | |
| Voice notes to text | Groq `whisper-large-v3-turbo` | |
| Pictures | RunPod, `qwen-image-t2i` | Editing: `qwen-image-edit`. Extending: `google-nano-banana-2-edit` |

An Anthropic provider is built and not switched on; Claude would be a one-line
change if you want the writing done by it. There is also a stand-in that writes
without calling anything, which is what local development uses so it costs
nothing.

**What this means for your brain files:** keep them free of anything tied to one
vendor, as `how-visuals-are-made.md` already says. Nothing in the product
assumes a particular model, and we would like to keep it that way so the choice
stays yours.

**Worth knowing:** Groq's free tier is about 8,000 tokens a minute across the
whole deploy, which is roughly three generations a minute for everyone using it
at once. Fine for you and a first client; not fine for a cohort. Moving to a
paid tier or to Claude is a cost decision, not a code one.

---

## 3. What it can connect to

Six capabilities, two providers, all sign-in-and-read. Your `Connections/`
folder maps sixteen; these are the six that exist.

| Connection | What it does |
|---|---|
| Sent email (Gmail) | Reads sent mail as writing samples |
| Google Docs and Slides | Reads documents |
| Calendar | Reads events |
| YouTube captions | Reads captions as writing samples |
| LinkedIn profile | Reads the profile |
| LinkedIn posts | Reads posts as writing samples |

Each is a separate consent: signing in for one does not grant another. Tokens
are encrypted. **Nothing writes, posts or sends anywhere.** There is no
scheduler, so nothing runs on its own.

Also built, and not an OAuth connection: a **website reader** that crawls a
person's own site — sitemap and its own links, honouring `robots.txt`, up to
sixteen pages, reading stylesheets for real colours and fonts. It pulls name,
tagline, services, contact, palette and typefaces without a model. It is how a
brand gets started in under a minute.

**Your entry 11 matches what we found:** LinkedIn's API will not let a product
read a member's own posts without partner approval, and posting on someone's
behalf is restricted. Our LinkedIn posts capability is behind a flag that is off
by default for exactly that reason. Treat "LinkedIn automation" as needing a
partnership, not a sprint.

**The scheduler you need for the fourteen automations is not built.** It is
ours to build and we have not. Same for the other ten connections.

---

## 4. How it renders visuals

**Code and render, exactly as `how-visuals-are-made.md` says.** Visuals are HTML
and CSS built from the person's palette and type, with real text. No picture
model touches words, logos, numbers or charts.

Each piece currently produces three artboards — post image at the format's
frame, quote card 1080×1080, carousel frames 1080×1350 — laid out from the
brand's colours and fonts, with the text live and editable in place.

**But the renderer is the browser, not a server.** The page becomes a PNG with
`html-to-image`, in the person's own browser, from what is on screen. PDFs are a
separate path through `@react-pdf/renderer`, which draws its own document rather
than rendering the HTML.

So the thing you describe — *"the product's own renderer (a headless browser) …
the team builds this once"* — **is the piece that is missing**, and it is ours.
Until it exists:

- Ten slides are consistent only because one template made them, not because a
  server rendered them identically.
- Nothing can be rendered without someone having the page open.
- The legibility floor can be checked in the DOM but not on the final file.

We think this is the single highest-value thing on our side, because the
infographic work in `06-formats/infographic.md` depends on it and so does any
batch or scheduled output.

**A picture model is wired** (RunPod) for photographs and textures only, as an
optional layer behind the artboard. That matches your table.

---

## What we would like back

1. **Is the load list in `load-order.md` final enough to code against?** It
   decides the shape of our loader.
2. **Do you want the brain kept as files**, parsed by us, with `Status`
   controlling what loads — or moved into the database?
3. **Who writes?** Groq is free and adequate; Claude is a config change and
   costs money. Your call, and it affects nothing else.

## What we are doing next, without waiting

- The renderer.
- Rebuilding our check as your Judge: a measured gate, then five yes-or-no
  questions with evidence. Today it prints one score out of a hundred, which
  `judgement-is-not-measurement.md` rules out, and you were right about it on
  the call before we had read the rule.
