"use server";

/**
 * The shelf's own actions (T5).
 *
 * His rule 1: "The person adds, changes and removes. The system never writes
 * here, except to file something the person asked it to keep." So every
 * action here is started by a person, and there is no model call in the file.
 */
import { revalidatePath } from "next/cache";
import { actionScope } from "@/lib/auth/workspace";
import { addKnowledge, deleteKnowledge, updateKnowledge, type KnowledgeKind, type Quotable } from "@/lib/data/knowledge";

function read(fd: FormData) {
  return {
    title: String(fd.get("title") ?? ""),
    kind: String(fd.get("kind") ?? "note") as KnowledgeKind,
    about: String(fd.get("about") ?? ""),
    useFor: String(fd.get("useFor") ?? ""),
    quotable: String(fd.get("quotable") ?? "ask") as Quotable,
    body: String(fd.get("body") ?? ""),
    source: String(fd.get("source") ?? ""),
  };
}

export async function addKnowledgeAction(fd: FormData): Promise<void> {
  const tenantId = String(fd.get("tenantId"));
  const scope = await actionScope(tenantId);
  await addKnowledge(scope, read(fd));
  revalidatePath(`/w/${tenantId}/brand/knowledge`);
}

export async function updateKnowledgeAction(fd: FormData): Promise<void> {
  const tenantId = String(fd.get("tenantId"));
  const scope = await actionScope(tenantId);
  await updateKnowledge(scope, String(fd.get("id")), read(fd));
  revalidatePath(`/w/${tenantId}/brand/knowledge`);
}

export async function deleteKnowledgeAction(fd: FormData): Promise<void> {
  const tenantId = String(fd.get("tenantId"));
  const scope = await actionScope(tenantId);
  await deleteKnowledge(scope, String(fd.get("id")));
  revalidatePath(`/w/${tenantId}/brand/knowledge`);
}
