"use client";

/**
 * Editing an infographic's parts by hand (T6, "editable after generation").
 *
 * This is the reason the model writes PARTS rather than markup or a picture:
 * a title and a row of labels can be corrected in place, where a generated
 * image can only be thrown away and redrawn. The person is the editor here;
 * nothing on this panel calls a model.
 *
 * The caps and the rules come from lib/visual/infographic, so a hand edit
 * cannot put on the canvas anything the generator would have been refused --
 * including a second emphasis, which his eye-reads check 3 forbids.
 */
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { btnClass } from "@/components/btn";
import { KIND_LABEL, LIMITS, parseInfographic, type Infographic, type InfographicItem } from "@/lib/visual/infographic";

export function InfographicEditor({ info, onSave, busy }: {
  info: Infographic;
  onSave: (next: Infographic) => void;
  busy: boolean;
}) {
  const [draft, setDraft] = useState<Infographic>(info);
  const [dirty, setDirty] = useState(false);
  const [seen, setSeen] = useState(info);

  // A redraw replaces the parts under the editor: take the new ones unless
  // the person has unsaved words of their own, which are never discarded.
  // Adjusted during the render that brings them, not in an effect, so there
  // is no second pass with the old parts on screen.
  if (info !== seen) {
    setSeen(info);
    if (!dirty) setDraft(info);
  }

  const change = (next: Infographic) => { setDraft(next); setDirty(true); };
  const setItem = (i: number, patch: Partial<InfographicItem>) =>
    change({ ...draft, items: draft.items.map((it, n) => (n === i ? { ...it, ...patch } : it)) });

  const limit = LIMITS[draft.kind];
  const canAdd = draft.items.length < limit.max;
  const canRemove = draft.items.length > limit.min;
  // What would actually be saved: the parser is the same one the server runs,
  // so the button is disabled for exactly the shapes the server would refuse.
  const valid = !!parseInfographic(draft);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs font-medium">{KIND_LABEL[draft.kind]} · parts</p>

      <label className="flex flex-col gap-1">
        <span className="label-mono text-ink-faint">Title</span>
        <input
          value={draft.title}
          onChange={(e) => change({ ...draft, title: e.target.value })}
          className="min-h-9 px-2 rounded-sm border border-hairline bg-field text-sm"
          placeholder="The point, not the topic"
        />
      </label>

      {draft.kind === "comparison" ? (
        <div className="grid grid-cols-2 gap-2">
          {[0, 1].map((n) => (
            <input
              key={n}
              value={draft.sides?.[n] ?? ""}
              onChange={(e) => {
                const sides: [string, string] = [draft.sides?.[0] ?? "", draft.sides?.[1] ?? ""];
                sides[n] = e.target.value;
                change({ ...draft, sides });
              }}
              className="min-h-9 px-2 rounded-sm border border-hairline bg-field text-sm"
              placeholder={n === 0 ? "Left column" : "Right column"}
            />
          ))}
        </div>
      ) : null}

      <ul className="flex flex-col gap-2 list-none p-0 m-0">
        {draft.items.map((it, i) => (
          <li key={i} className="flex flex-col gap-1 rounded-sm border border-hairline p-2">
            <div className="flex gap-1.5">
              <input
                value={it.label}
                onChange={(e) => setItem(i, { label: e.target.value })}
                className="grow min-w-0 min-h-9 px-2 rounded-sm border border-hairline bg-field text-sm"
                placeholder="Label"
              />
              <input
                value={it.value ?? ""}
                onChange={(e) => setItem(i, { value: e.target.value })}
                className="w-20 shrink-0 min-h-9 px-2 rounded-sm border border-hairline bg-field text-sm"
                placeholder={draft.kind === "timeline" ? "Date" : "Value"}
              />
            </div>
            <input
              value={it.note ?? ""}
              onChange={(e) => setItem(i, { note: e.target.value })}
              className="min-h-9 px-2 rounded-sm border border-hairline bg-field text-sm"
              placeholder="The line beside it"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                <input
                  type="radio"
                  name="infographic-emphasis"
                  checked={!!it.emphasis}
                  onChange={() =>
                    // One at a time, by construction: if two stand out,
                    // neither does (how-the-eye-reads, check 3).
                    change({ ...draft, items: draft.items.map((x, n) => ({ ...x, emphasis: n === i ? true : undefined })) })
                  }
                />
                This one carries the point
              </label>
              <button
                type="button"
                onClick={() => change({ ...draft, items: draft.items.filter((_, n) => n !== i) })}
                disabled={!canRemove}
                className="text-ink-faint hover:text-accent disabled:opacity-40 p-1"
                aria-label={`Remove part ${i + 1}`}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <label className="flex flex-col gap-1">
        <span className="label-mono text-ink-faint">Source</span>
        <input
          value={draft.source ?? ""}
          onChange={(e) => change({ ...draft, source: e.target.value })}
          className="min-h-9 px-2 rounded-sm border border-hairline bg-field text-sm"
          placeholder="Where the numbers came from"
        />
      </label>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => change({ ...draft, items: [...draft.items, { label: "" }] })}
          disabled={!canAdd}
          className={btnClass("ghost", "sm")}
        >
          <Plus size={14} aria-hidden="true" /> Add a part
        </button>
        <button
          type="button"
          onClick={() => { onSave(draft); setDirty(false); }}
          disabled={busy || !dirty || !valid}
          className={btnClass("primary", "sm")}
        >
          {busy ? "Saving…" : "Save parts"}
        </button>
      </div>
      {!valid && dirty ? (
        <p className="text-xs text-accent">
          Every part needs a label, and a {KIND_LABEL[draft.kind].toLowerCase()} needs at least {limit.min}.
        </p>
      ) : null}
    </div>
  );
}
