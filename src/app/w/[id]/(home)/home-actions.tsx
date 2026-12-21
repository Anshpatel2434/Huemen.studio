"use client";

import { useState } from "react";
import { ChevronDown, ClipboardPaste, Copy, Plus } from "lucide-react";
import { Modal, Menu, MenuItem } from "@/components/ui";
import { btnClass } from "@/components/btn";
import { BriefPrompt, NewProjectModal } from "./create-project";
import { WhatsNew } from "./whats-new";

/**
 * Brand home's create actions. One primary way in -- New project -- with the
 * two other ways (paste notes, like a past project) folded into a small menu so
 * the header reads as a single action, not three competing ones. Plus the
 * one-time "what's new" note.
 */
export function HomeActions({ tenantId, projects, showWhatsNew }: {
  tenantId: string;
  projects: { id: string; name: string }[];
  showWhatsNew: boolean;
}) {
  const [creating, setCreating] = useState<null | "blank" | "copy">(null);
  const [notes, setNotes] = useState(false);
  const [menu, setMenu] = useState(false);
  return (
    <>
      {showWhatsNew && <WhatsNew onStart={() => setCreating("blank")} />}
      <div className="relative flex items-center gap-1.5">
        <button type="button" onClick={() => setCreating("blank")} className={btnClass("primary", "sm")}><Plus size={15} aria-hidden="true" /> New project</button>
        <button type="button" onClick={() => setMenu((o) => !o)} aria-haspopup="menu" aria-expanded={menu} aria-label="More ways to start" className="min-h-9 px-2 rounded-full text-ink-muted hover:bg-hover hover:text-ink transition-colors"><ChevronDown size={16} aria-hidden="true" /></button>
        {menu && (
          <>
            <div className="fixed inset-0" style={{ zIndex: "var(--z-dropdown)" }} onClick={() => setMenu(false)} />
            <Menu label="More ways to start" className="absolute right-0 top-11 w-56 pop">
              <MenuItem icon={<ClipboardPaste size={15} aria-hidden="true" />} onClick={() => { setMenu(false); setNotes(true); }}>Paste notes</MenuItem>
              {projects.length > 0 && (
                <MenuItem icon={<Copy size={15} aria-hidden="true" />} onClick={() => { setMenu(false); setCreating("copy"); }}>Like a past one</MenuItem>
              )}
            </Menu>
          </>
        )}
      </div>
      <NewProjectModal tenantId={tenantId} projects={projects} mode={creating} onClose={() => setCreating(null)} />
      <Modal open={notes} onClose={() => setNotes(false)} title="Describe the brand and start the brief" width={640}>
        <BriefPrompt tenantId={tenantId} autoFocus />
      </Modal>
    </>
  );
}

/** "New project" inside an empty state. */
export function NewProjectButton({ tenantId }: { tenantId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnClass("primary")}><Plus size={15} aria-hidden="true" /> New project</button>
      <NewProjectModal tenantId={tenantId} projects={[]} mode={open ? "blank" : null} onClose={() => setOpen(false)} />
    </>
  );
}
