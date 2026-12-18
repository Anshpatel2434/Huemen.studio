"use client";

/**
 * The three screens T9 added, in his order: the CORE, what it sells, and the
 * rules (relationships and decisions).
 *
 * "First the profile, then positioning, voice, effects, look -- which is the
 * design system -- offers, what it sells, pricing, relationships, decisions,
 * history." / "All these things should be made in onboarding every time. Till
 * then it will not work properly." -- 05:58-06:18.
 *
 * Nothing here is required. His template's rule is "every file starts empty or
 * with [NEEDS]. Nothing is guessed" -- so a skipped answer becomes a named gap
 * the context block carries, which is far better than a plausible invention.
 */
import { useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { btnClass } from "@/components/btn";
import { BRAND_MODES, DECISION_SUBJECTS, EDITIONS, MAX_HARD_RULES, PROMISES, SENTENCES, TESTS, type SentenceKey } from "@/lib/brand/core";
import { Card, Field, Go, Split } from "./short-flow";
import { useStepDraft } from "./draft";
import { offersAction, positionAction, rulesAction, type CoreForm } from "./actions";

// =============================================================================
// The CORE -- his "read first, every time" page
// =============================================================================

const EMPTY_FORM: CoreForm = {
  name: "", role: "", edition: null, brandMode: null,
  sentences: {}, against: "", reader: "",
  promises: ["", "", ""], proofPoint: "", hardRules: [""],
};

export function PositionScreen({ tenantId, saved }: { tenantId: string; saved: Partial<CoreForm> }) {
  const [form, setForm] = useStepDraft<CoreForm>("short:core", { ...EMPTY_FORM, ...saved });
  const [moving, go] = useTransition();
  const set = (patch: Partial<CoreForm>) => setForm({ ...form, ...patch });
  const setSentence = (k: SentenceKey, text: string) => set({ sentences: { ...form.sentences, [k]: text } });
  const answered = SENTENCES.filter((s) => (form.sentences[s.key] ?? "").trim()).length;

  return (
    <Split
      tenantId={tenantId}
      at="position"
      back="audience"
      wide
      title={<>What do you actually <span className="serif-accent">stand for?</span></>}
      sub="The page everything else is read against. Leave anything you're unsure of blank — a blank is kept as an open question, and nothing gets invented to fill it."
      actions={
        <Go
          label="Continue"
          busy={moving && "Saving"}
          note={answered < SENTENCES.length ? `${SENTENCES.length - answered} of the four sentences still open. That's allowed.` : undefined}
          onClick={() => go(async () => { await positionAction(tenantId, form); })}
        />
      }
      panel={
        <Card className="flex flex-col gap-6">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Your name">
              <input value={form.name} onChange={(e) => set({ name: e.target.value })} className="field" />
            </Field>
            <Field label="What you do, in one line">
              <input value={form.role} onChange={(e) => set({ role: e.target.value })} placeholder="Brand strategist" className="field" />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Edition" hint="Optional.">
              <Pick options={EDITIONS} value={form.edition} onPick={(v) => set({ edition: v })} />
            </Field>
            <Field label="Brand mode" hint="Optional.">
              <Pick options={BRAND_MODES} value={form.brandMode} onPick={(v) => set({ brandMode: v })} />
            </Field>
          </div>

          <div className="flex flex-col gap-3 border-t border-hairline pt-5">
            <p className="label-mono text-ink-faint">The four sentences</p>
            {SENTENCES.map((s) => (
              <label key={s.key} className="flex flex-col gap-1">
                <span className="text-sm">
                  {s.stem} …
                  {/* The test is shown with the question, so the answer is
                      written to survive it rather than failing one later. */}
                  {s.test ? <span className="text-ink-faint"> — {TESTS[s.test]}</span> : null}
                </span>
                <textarea
                  rows={2}
                  value={form.sentences[s.key] ?? ""}
                  onChange={(e) => setSentence(s.key, e.target.value)}
                  className="field"
                />
              </label>
            ))}
          </div>

          <div className="flex flex-col gap-3 border-t border-hairline pt-5">
            <Field label="What the work stands against" hint="A habit or a way of thinking in your field. Never a person, never a named firm.">
              <textarea rows={2} value={form.against} onChange={(e) => set({ against: e.target.value })} className="field" />
            </Field>
            <Field label="The reader, at their most extreme" hint="And what they'd turn to if you didn't exist.">
              <textarea rows={2} value={form.reader} onChange={(e) => set({ reader: e.target.value })} className="field" />
            </Field>
            <Field label="One proof point" hint="Exact enough to carry the claim on its own.">
              <textarea rows={2} value={form.proofPoint} onChange={(e) => set({ proofPoint: e.target.value })} className="field" />
            </Field>
          </div>

          <div className="flex flex-col gap-2 border-t border-hairline pt-5">
            <p className="label-mono text-ink-faint">{PROMISES} promises</p>
            <p className="text-xs text-ink-muted">Each one could be broken, and someone would notice.</p>
            {form.promises.map((v, i) => (
              <input
                key={i}
                value={v}
                onChange={(e) => set({ promises: form.promises.map((x, n) => (n === i ? e.target.value : x)) })}
                className="field"
                placeholder={`Promise ${i + 1}`}
              />
            ))}
          </div>

          <List
            label="Hard rules"
            hint={`Things that must never happen in a piece under your name. Never more than ${MAX_HARD_RULES}.`}
            items={form.hardRules}
            max={MAX_HARD_RULES}
            placeholder="Never name a client without asking"
            onChange={(hardRules) => set({ hardRules })}
          />
        </Card>
      }
    />
  );
}

function Pick<T extends readonly string[]>({ options, value, onPick }: {
  options: T; value: T[number] | null; onPick: (v: T[number] | null) => void;
}) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          // Pressing the chosen one again clears it, so a wrong tap is not permanent.
          onClick={() => onPick(value === o ? null : (o as T[number]))}
          className={btnClass(value === o ? "primary" : "ghost", "sm")}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

function List({ label, hint, items, max, placeholder, onChange }: {
  label: string; hint: string; items: string[]; max: number; placeholder: string;
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-hairline pt-5">
      <p className="label-mono text-ink-faint">{label}</p>
      <p className="text-xs text-ink-muted">{hint}</p>
      {items.map((v, i) => (
        <div key={i} className="flex gap-1.5">
          <input
            value={v}
            onChange={(e) => onChange(items.map((x, n) => (n === i ? e.target.value : x)))}
            className="field grow"
            placeholder={placeholder}
          />
          <button
            type="button"
            onClick={() => onChange(items.filter((_, n) => n !== i))}
            disabled={items.length <= 1}
            className="text-ink-faint hover:text-accent disabled:opacity-40 px-1"
            aria-label={`Remove ${label} ${i + 1}`}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>
      ))}
      {items.length < max ? (
        <button type="button" onClick={() => onChange([...items, ""])} className={`${btnClass("ghost", "sm")} self-start`}>
          <Plus size={14} aria-hidden="true" /> Add one
        </button>
      ) : null}
    </div>
  );
}

// =============================================================================
// What it sells
// =============================================================================

export function OffersScreen({ tenantId, saved }: { tenantId: string; saved: { offers: string; pricing: string } }) {
  const [form, setForm] = useStepDraft("short:offers", saved);
  const [moving, go] = useTransition();
  return (
    <Split
      tenantId={tenantId}
      at="offers"
      back="words"
      title={<>What are you <span className="serif-accent">selling?</span></>}
      sub="So a piece can point at the right thing, and never invent a price."
      actions={<Go label="Continue" busy={moving && "Saving"} onClick={() => go(async () => { await offersAction(tenantId, form); })} />}
      panel={
        <Card className="flex flex-col gap-5">
          <Field label="What you offer" hint="One per line.">
            <textarea rows={4} value={form.offers} onChange={(e) => setForm({ ...form, offers: e.target.value })} placeholder={"1:1 coaching\nSix-week cohort\nTeam workshop"} className="field" autoFocus />
          </Field>
          <Field label="What it costs" hint="Optional. Left blank, nothing will ever state a price.">
            <textarea rows={3} value={form.pricing} onChange={(e) => setForm({ ...form, pricing: e.target.value })} placeholder="Cohort £1,200 · workshops from £3,000" className="field" />
          </Field>
        </Card>
      }
    />
  );
}

// =============================================================================
// The rules: who may be named, and what is decided once
// =============================================================================

type PersonRow = { name: string; whoTheyAre: string; mayBeNamed: "yes" | "no" | "ask"; mayBeDescribed: boolean };
const BLANK: PersonRow = { name: "", whoTheyAre: "", mayBeNamed: "ask", mayBeDescribed: false };

export function RulesScreen({ tenantId, saved }: {
  tenantId: string;
  saved: { people: PersonRow[]; decisions: { subject: string; decision: string }[] };
}) {
  const [people, setPeople] = useStepDraft<PersonRow[]>("short:people", saved.people.length ? saved.people : [BLANK]);
  const [decisions, setDecisions] = useStepDraft("short:decisions", saved.decisions);
  const [moving, go] = useTransition();

  return (
    <Split
      tenantId={tenantId}
      at="rules"
      back="offers"
      wide
      title={<>Settle it <span className="serif-accent">once.</span></>}
      sub="Asked here, used every time — so nobody re-answers it on a Tuesday afternoon."
      actions={<Go label="Continue" busy={moving && "Saving"} onClick={() => go(async () => { await rulesAction(tenantId, { people, decisions }); })} />}
      panel={
        <Card className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <p className="label-mono text-ink-faint">Who may be named</p>
            <p className="text-xs text-ink-muted">
              Anyone not on this list is never named — a draft asks first instead of guessing. You can add people later, as they come up.
            </p>
            {people.map((p, i) => (
              <div key={i} className="flex flex-col gap-1.5 rounded-sm border border-hairline p-2">
                <div className="flex gap-1.5">
                  <input
                    value={p.name}
                    onChange={(e) => setPeople(people.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))}
                    className="field grow" placeholder="Name"
                  />
                  <input
                    value={p.whoTheyAre}
                    onChange={(e) => setPeople(people.map((x, n) => (n === i ? { ...x, whoTheyAre: e.target.value } : x)))}
                    className="field grow" placeholder="Client, mentor, former employer…"
                  />
                  <button
                    type="button"
                    onClick={() => setPeople(people.filter((_, n) => n !== i))}
                    disabled={people.length <= 1}
                    className="text-ink-faint hover:text-accent disabled:opacity-40 px-1"
                    aria-label={`Remove person ${i + 1}`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <Pick
                    options={["yes", "no", "ask"] as const}
                    value={p.mayBeNamed}
                    onPick={(v) => setPeople(people.map((x, n) => (n === i ? { ...x, mayBeNamed: v ?? "ask" } : x)))}
                  />
                  <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                    <input
                      type="checkbox"
                      checked={p.mayBeDescribed}
                      onChange={(e) => setPeople(people.map((x, n) => (n === i ? { ...x, mayBeDescribed: e.target.checked } : x)))}
                    />
                    May be described without the name
                  </label>
                </div>
              </div>
            ))}
            <button type="button" onClick={() => setPeople([...people, BLANK])} className={`${btnClass("ghost", "sm")} self-start`}>
              <Plus size={14} aria-hidden="true" /> Add someone
            </button>
          </div>

          <div className="flex flex-col gap-2 border-t border-hairline pt-5">
            <p className="label-mono text-ink-faint">Decided once</p>
            <p className="text-xs text-ink-muted">Leave any of these blank and it stays an open question rather than a default.</p>
            {DECISION_SUBJECTS.map((subject) => {
              const at = decisions.findIndex((d) => d.subject === subject);
              const value = at >= 0 ? decisions[at].decision : "";
              return (
                <label key={subject} className="grid grid-cols-[1fr_1.4fr] gap-2 items-center">
                  <span className="text-sm">{subject}</span>
                  <input
                    value={value}
                    onChange={(e) => {
                      const next = e.target.value;
                      setDecisions(
                        at >= 0
                          ? decisions.map((d, n) => (n === at ? { ...d, decision: next } : d))
                          : [...decisions, { subject, decision: next }],
                      );
                    }}
                    className="field"
                  />
                </label>
              );
            })}
          </div>
        </Card>
      }
    />
  );
}
