import { Library } from "lucide-react";
import { workspaceScope } from "@/lib/auth/workspace";
import { listKnowledge, KIND_LABEL, QUOTABLE_LABEL, type KnowledgeItem } from "@/lib/data/knowledge";
import { DocPage } from "@/components/doc-page";
import { Badge, EmptyState, SubmitButton } from "@/components/ui";
import { btnClass } from "@/components/btn";
import { addKnowledgeAction, deleteKnowledgeAction, updateKnowledgeAction } from "./actions";

export const metadata = { title: "Knowledge" };
export const dynamic = "force-dynamic";

/**
 * Brand core › Knowledge -- the shelf the person owns (T5).
 *
 * "Knowledge, which is like memory... I have written it in ours but I have not
 * seen it" (15:37). His Personal Brain has the folder; the product had nothing
 * to put in it. The fields on this page are his card, field for field.
 */

function Field({ name, label, defaultValue, placeholder, rows, hint }: {
  name: string; label: string; defaultValue?: string; placeholder?: string; rows?: number; hint?: string;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium mb-1.5">{label}</span>
      {rows
        ? <textarea name={name} defaultValue={defaultValue} placeholder={placeholder} rows={rows} className="field" />
        : <input name={name} defaultValue={defaultValue} placeholder={placeholder} className="field" />}
      {hint && <span className="block text-xs text-ink-faint mt-1">{hint}</span>}
    </label>
  );
}

/** His card's two closed fields. Native selects: four options and three, inside a server form. */
function Picks({ kind = "note", quotable = "ask" }: { kind?: string; quotable?: string }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label className="block">
        <span className="block text-sm font-medium mb-1.5">Kind</span>
        <select name="kind" defaultValue={kind} className="field">
          {Object.entries(KIND_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="block text-sm font-medium mb-1.5">May be quoted in public</span>
        <select name="quotable" defaultValue={quotable} className="field">
          {Object.entries(QUOTABLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {/* The careful default, because an item nobody cleared is one a draft must not print. */}
        <span className="block text-xs text-ink-faint mt-1">Ask me first, unless you say otherwise.</span>
      </label>
    </div>
  );
}

function Item({ tenantId, item }: { tenantId: string; item: KnowledgeItem }) {
  return (
    <details className="border border-hairline rounded-md">
      <summary className="cursor-pointer min-h-11 flex flex-wrap items-center gap-2 px-4 py-3">
        <span className="font-medium flex-1 min-w-0 truncate">{item.title}</span>
        <Badge tone="neutral">{KIND_LABEL[item.kind]}</Badge>
        {/* Never-quoted is the one worth flagging: it changes what a draft may do. */}
        {item.quotable === "no" && <Badge tone="accent">Never quoted</Badge>}
      </summary>
      <form action={updateKnowledgeAction} className="flex flex-col gap-3 px-4 pb-4 border-t border-hairline pt-4">
        <input type="hidden" name="tenantId" value={tenantId} />
        <input type="hidden" name="id" value={item.id} />
        <Field name="title" label="Title" defaultValue={item.title} />
        <Picks kind={item.kind} quotable={item.quotable} />
        <Field name="about" label="About" defaultValue={item.about} rows={2} hint="One line." />
        <Field name="useFor" label="Use it for" defaultValue={item.useFor} rows={2} />
        <Field name="source" label="Source" defaultValue={item.source ?? ""} placeholder="A link, or where it came from" />
        <Field
          name="body"
          label={item.kind === "theirs" ? "Notes on it" : "The note"}
          defaultValue={item.body}
          rows={6}
          hint={item.kind === "theirs"
            ? "Someone else's work is a source to name, never text to reuse — so this is never sent to a draft."
            : "Your own material. Your views here can be written as yours."}
        />
        <div className="flex items-center gap-2">
          <SubmitButton variant="primary" size="sm" pendingLabel="Saving…">Save</SubmitButton>
          <button formAction={deleteKnowledgeAction} className={btnClass("ghost", "sm")}>Remove</button>
        </div>
      </form>
    </details>
  );
}

export default async function KnowledgePage({ params }: PageProps<"/w/[id]/brand/knowledge">) {
  const { id } = await params;
  const { scope } = await workspaceScope(id);
  const items = await listKnowledge(scope);

  return (
    <DocPage
      eyebrow="Brand core · Knowledge"
      title="What you know, and"
      accent="want kept."
      sub="Your own shelf: notes, documents, links, how your field works, how you do things. Drafts read it when a piece touches its subject. Nothing here is shared with anyone else's workspace."
    >
      <div className="flex flex-col gap-6 max-w-3xl">
        {items.length === 0 ? (
          <div className="border-y border-hairline">
            <EmptyState icon={<Library size={18} />} title="Nothing on the shelf yet" sub="Add the first thing below. A note you want remembered, a document you work from, or a link worth keeping." />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {items.map((i) => <Item key={i.id} tenantId={id} item={i} />)}
          </div>
        )}

        <form action={addKnowledgeAction} className="flex flex-col gap-3 border-t border-hairline pt-6">
          <p className="font-medium">Add to the shelf</p>
          <input type="hidden" name="tenantId" value={id} />
          <Field name="title" label="Title" placeholder="What is it?" />
          <Picks />
          <Field name="about" label="About" rows={2} hint="One line." />
          <Field name="useFor" label="Use it for" rows={2} placeholder="When should a draft reach for this?" />
          <Field name="source" label="Source" placeholder="A link, or where it came from" />
          <Field name="body" label="The note" rows={5} />
          <div><SubmitButton variant="primary" size="sm" pendingLabel="Adding…">Add</SubmitButton></div>
          {/* His rule, said once on the page rather than per field. */}
          <p className="text-xs text-ink-faint">
            A fact inside a note isn&apos;t a fact on file: a number, a name or a claim about the world is checked or attributed before a draft prints it.
          </p>
        </form>
      </div>
    </DocPage>
  );
}
