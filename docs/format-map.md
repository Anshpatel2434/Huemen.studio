# His format cards against our formats

T12. Written 14 December 2026, from `06-formats` (13 cards, read) and
`src/lib/content/formats.ts` (13 formats, read).

The point of this file is to stop us keeping two format libraries. It says what
each side has, where they meet, and which of the two should own what.

---

## They are not the same kind of thing

Ours is **routing and rendering**:

```ts
{ key, label, channel, platform, templateKey, frame: { w, h, label }, carousel?, reply? }
```

Thirteen rows, each pointing at a prompt template in `prompt_templates`, which
is prose a person can edit in Settings.

His is **the specification for a kind of piece**. A card carries the label block
every brain file has, then: hard limits · anatomy (named parts, each with a job
and a size) · kinds · numbered rules · *checks before the Judge, measured, not
judged* · a hand-over.

The LinkedIn post card, for instance, gives six anatomy parts (opening, ground,
turn, point, use, close) with the rule *"not every post has all six; every post
has 1, 4 and one of 2 or 5"*, six kinds it can be, eleven rules, and seven
measured checks including *"words a sentence, against the person's own measured
range — count it; do not judge it by ear."*

**So they do not compete.** His card is the content of the instruction; our row
is where the piece goes and what size it renders at. The useful merge is:

> **His cards own the craft. Our rows own the channel, the frame and the
> carousel flag. The prompt template stops being hand-written prose and becomes
> the card.**

That also answers the "two libraries" worry: there is one library, his, and our
table shrinks to routing.

---

## The map

**Both sides have it** — his card should become the instruction behind ours.

| His card | Our key | Note |
|---|---|---|
| `linkedin-post` | `linkedin_post` | Closest match on either side. Start here |
| `carousel` | `ig_carousel` | His is one card for LinkedIn documents *and* Instagram; ours is Instagram only, with `carousel: true` also set on `linkedin_post`. His shape is better |
| `newsletter-issue` | `newsletter_section` | **Settled 16 December: his.** A whole issue. Our row widens to match |
| `talk` | `talk_abstract` | **Settled 16 December: his.** One button, four artefacts — the talk, the deck, a spoken pitch, a piece to camera |
| `email-reply` | `pitch_email` | **Different jobs.** His is a reply in a thread, in one of seven moves; ours is an outbound pitch. We need both; neither replaces the other |
| `linkedin-profile` | `bio` | **Open 16 December, on feasibility not scope.** Three of the four parts are ours to build; the photo is not. See below |
| `quote-card` | — | We *have* this, as an artboard, not a format. See below |

**His, that we do not have.** Seven, and several are jobs he named on the call:

| His card | Why it matters |
|---|---|
| `infographic` | **T6.** Fully specified: seven kinds, eight chart rules |
| ~~`pdf-guide`~~ | **Built 17 December** as `pdf_guide`. His card is the instruction |
| ~~`proposal`~~ | **Built 17 December** as `proposal`. His card is the instruction |
| `about-page` | A full page, not a bio |
| `web-page` | "The sections a page is built from, and the one job each has" |
| `search-article` | Shelf 09 search-and-authority leans on this |
| `quote-card` | We render it; we have no card saying how one is built |

**Ours, that he does not have.** Seven short-form and reply formats:

`hook_set` · `ig_caption` · `x_post` · `threads_post` · `linkedin_comment` ·
`whatsapp_message` · `slack_message`

Four of those are replies, and his `email-reply` card covers the *shape* of a
reply in seven moves, which probably generalises to all four. The other three
are platform variants of a short post.

These are ours to contribute back, written as cards in his format, rather than
kept privately in our table.

---

## What to do, and in what order

1. **Do not build any new format until its card exists.** `infographic`,
   `pdf-guide` and `proposal` all have cards already; the first two are T6 and a
   call commitment. **Two of the four documents broke this rule on 17 December,
   knowingly** — see "The four documents" below.
2. ~~Settle the three scope mismatches~~ **Settled 16 December.** Newsletter and
   talk both go to his scope: a whole issue, and one button producing four
   artefacts. The LinkedIn profile is answered below on what is possible rather
   than on what we want.
3. **Pilot the merge on `linkedin_post`.** Make the card the instruction and
   keep the row for routing. One format, end to end, before touching the rest.
4. **Write our seven as cards** in his label format and hand them over, so his
   library covers short form and replies.

## What the pilot has to prove

The LinkedIn post card is not a prompt. It contains things our pipeline has
nowhere to put:

- **Measured checks before the Judge** — character counts, words a sentence
  against the person's own range, longest paragraph, hashtag and emoji counts.
  These are the *gate* from T4, and they live per-format.
- **`[NEEDS: …]`** — a post with one left cannot be handed over as finished.
- **A hand-over shape** — the post, the first comment, and three lines: what it
  is built on, what was assumed, what is missing.
- **Anatomy as structure**, not prose. Six named parts with sizes, and a rule
  about which are required.
- **"Not the same opening shape or the same idea as the last five posts"** —
  needs `history/`, which we do not keep.

So T12 is not a renaming exercise, and the pilot is really the first slice of
T4 and T10. That is the right order anyway: a format card is where the gate,
the anatomy and the hand-over all meet.

## The five layers the card's gate refers to

`01-operating-rules/ai-writing-rules.md` defines five, and the LinkedIn card's
measured checks run all of them:

1. **Punctuation** — no em dash ever, no semicolons, one exclamation mark at
   most, no ellipsis for drama, no emoji unless it is their habit.
2. **Words** — about sixty banned (delve, leverage, seamless, robust, unlock,
   thought leader) plus inflated praise.
3. **Phrases** — "in today's fast-paced world", "it's not X, it's Y", "let's
   dive in", "studies show" with no source.
4. **Shapes** — what survives a word search: rule of three on repeat, even
   paragraphs, summary ending, false balance, hedge pile, sweeping opener,
   true-and-useless, corrective frame.
5. **The human test** — *"a piece reads as a person's when it holds things only
   they would know"*: a real detail, a real difficulty, a real choice. With the
   **swap test** — put someone else's name on it, and if it still works almost
   unchanged it is generic.

Only layers 1 to 3 are searchable. Layer 4 is read for, layer 5 is run as a
test, and the pass has an order: search 1–3, read 4, run 5 and the swap test,
then read the opening and ending aloud, *"that is where the marks hide most."*

Our gate can do 1 to 3 by counting. Layer 4 needs the model. Layer 5 is the
swap test, which is also question 3 of the Judge ("is it theirs?"), so the two
should share one implementation.


---

## The LinkedIn profile, part by part

*Settled 16 December. The question was whether the whole profile is even
possible from our side, so it is answered per part rather than yes or no.*

| Part | Can we? | What it needs |
|---|---|---|
| **About** | **Already built.** | The `bio` row writes this today |
| **Headline** | **Yes, small.** | A short format row. One line, 220 characters, same brand context, same check. A day |
| **Banner** | **Yes, once the renderer exists.** | `VISUAL_TEMPLATES` already carries `banner` at **1584×396**, which is LinkedIn's exact size, and the `bio` row already points at that frame. So the specification is done and the only missing piece is the renderer we owe anyway |
| **Profile photo** | **No, and deliberately not.** | A profile photo is a photograph of a real person. Generating one would mean fabricating a picture of the client, which is both outside what the brand context can honestly produce and the kind of thing we should not ship. What we *can* do with an uploaded photo: crop it square, strip the background, and check it against the visual identity. What we should also do is give the written guidance his card already contains |

**So: three of four, plus assistance on the fourth.** That is most of his card,
and the only genuine gap is one we should not close.

**One constraint worth stating plainly, because it applies to the whole profile
and to every format above it:** v1 does not publish to LinkedIn. Direct
publishing to the LinkedIn and Instagram APIs is named in the scope boundary as
out. So whatever the product writes or renders, the person copies or downloads it
and posts it themselves. That is not a gap in the profile work; it is the shape
of v1.

---

## The four documents

*Built 17 December, finishing T10's fourth box.*

Four of the ten jobs he listed (07:32-08:14) had no format row: a PDF guide, a
proposal, a case study, a business document. All four now exist, as a new
`document` channel: several sections read in order, markdown in the body, the
title as the first line and the next step as the last, so `splitDraft` reads
them like every other piece and nothing in storage changed.

**Two follow his cards. Two do not, because he has no card for them.**

| Format | Shape from | Status |
|---|---|---|
| `pdf_guide` | `06-formats/pdf-guide.md` | His. Cover title, headings, a callout per key point, one soft next step |
| `proposal` | `06-formats/proposal.md` | His. Why now, what we heard, the thinking, at a glance, the work, what is not included, the fee, the path, why this person |
| `case_study` | **Ours** | Situation, what was at stake, the thinking, the work, what changed |
| `business_document` | **Ours** | What this is and who it is for, then the substance under headings |

**The two marked "ours" need Sahil's eye.** His brain holds no card for a case
study or a business document -- confirmed by query, not assumed -- so their
section order is a reasonable guess by us, not his method. The pipeline says so
rather than hiding it: their load stage records *"Brand context only: his brain
has no card for this format"*, and the brain loader reports the missing card as
a gap in the prompt, so the model knows it is working without one. The fix is a
card from him, not more guessing from us.

**What his proposal card made us change.** It says: *"Fees and inclusions come
only from passed lines in `offers/`. If the person's price for this is not
settled there, the fee is a `[REVIEW]` item and the proposal is held."* Our
placeholder guard only ever matched the literal word "placeholder", so his
convention would have sailed through. It now matches `[REVIEW: ...]`, `[TBD]`
and `[TBC]` too, and a proposal written against a workspace with no settled
price comes back with `[REVIEW: fee]` in it and the editor refusing to approve
until someone deals with it. Verified on 17 December: four of them in one
proposal, flagged before it could go out.

**Three smaller decisions, each because the first attempt was wrong.**

- **A document is as long as its promise.** The first proposal was measured
  against how long his LinkedIn posts run and came back four lines long with
  none of its sections. Documents now get their own length rule instead of the
  measured one.
- **One version, not two.** Two full proposals is two documents to read before
  choosing, for a format whose value is in its structure rather than in how it
  opens. Variants earn their keep on a post, where the opening is the choice.
- **No recipe call for a document.** Every recipe he has written is for a post
  or an audit, so asking which of them fits a proposal has one answer; asked
  four times, the selector said "no recipe" four times, at a strong-model call
  each time. The selector is now skipped when no recipe's path names the
  format's family and the format is a document. The moment he writes a recipe
  for one, it narrows to it and the selector runs again.

**One thing to watch on the deploy.** On Groq's free tier (8,000 tokens per
minute) a document draft sits close to the ceiling, and with the recipe
selector in front of it the two together went over and failed the whole
request. Removing the selector call brought it back under. A paid tier would
remove the worry entirely; that is a spending decision, not a code one.
