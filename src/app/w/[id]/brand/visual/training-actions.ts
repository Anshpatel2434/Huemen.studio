"use server";

import { revalidatePath } from "next/cache";
import { actionScope } from "@/lib/auth/workspace";
import { decideDesignProposal } from "@/lib/data/design-training";

/**
 * The person's answer to a design proposal (T7). Yes writes it into their
 * workspace defaults; no leaves it alone. Either way it is their call: the
 * system never changes its own look.
 */
export async function decideDesignProposalAction(tenantId: string, id: string, accept: boolean): Promise<void> {
  const scope = await actionScope(tenantId);
  await decideDesignProposal(scope, id, accept);
  revalidatePath(`/w/${tenantId}/brand/visual`);
}
