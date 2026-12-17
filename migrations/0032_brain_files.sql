-- The System Brain as data (T8, brief §03).
--
-- What the product knows about the craft: drills, rules, selectors, playbooks,
-- format cards and recipes. One copy for everybody, no client names in it, and
-- no screen anywhere that shows it to a client -- "that brain will not be
-- accessible to anyone" (05:06). It reaches a client only as the shape of what
-- comes out.
--
-- tenant_id IS NULL means exactly that: shared. It is the same arrangement
-- prompt_templates already uses for global templates, policies included, so
-- there is one rule in this schema for "shared config" and not two. A non-null
-- tenant_id is room for a workspace's own file later; nothing writes one yet.
--
-- Every file carries a fixed label block -- Title, Shelf, Kind, Covers, Use
-- when, Don't use when, Needs from the Personal Brain, Produces, Leads to,
-- Source, Rights, Last checked, Status. Those are columns because the loader
-- selects on them. `labels` keeps the block verbatim as well, so a label we do
-- not have a column for yet is not lost on the way in.
CREATE TABLE brain_files (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid REFERENCES tenants(id) ON DELETE CASCADE,  -- NULL = System Brain
  -- Path under the brain's root, with "/" separators. The file's identity: a
  -- re-import of the same path updates rather than duplicates.
  path          text NOT NULL,
  title         text NOT NULL,
  shelf         text NOT NULL,
  kind          text NOT NULL,
  covers        text,
  use_when      text,
  dont_use_when text,
  -- "Needs from the Personal Brain": what this file cannot run without.
  needs         text,
  produces      text,
  leads_to      text,
  connections   text,
  source        text,
  rights        text,
  -- As written ("5 December 2026"). Not a date: it is prose in the files, and
  -- turning prose into a date is a guess that would silently be wrong.
  last_checked  text,
  status        text,
  body          text NOT NULL,
  labels        jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Of the file as it was read, so a re-import can skip what has not changed.
  checksum      text NOT NULL,
  imported_at   timestamptz NOT NULL DEFAULT now()
);

-- One row per path per scope. COALESCE gives the shared brain a stable scope
-- key, the same way uq_prompt_templates does, because NULL is not equal to
-- NULL and a plain UNIQUE would let the whole brain be imported twice.
CREATE UNIQUE INDEX uq_brain_files
  ON brain_files (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), path);
CREATE INDEX idx_brain_files_kind ON brain_files (kind);
CREATE INDEX idx_brain_files_shelf ON brain_files (shelf);

ALTER TABLE brain_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE brain_files FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON brain_files
  USING (tenant_id = app_current_tenant())
  WITH CHECK (tenant_id = app_current_tenant());

-- The shared brain is readable by every workspace and writable by none of
-- them: it is changed by an import, which runs as the admin.
CREATE POLICY system_brain_readable ON brain_files
  FOR SELECT USING (tenant_id IS NULL);

CREATE POLICY admin_all ON brain_files
  USING (app_is_admin())
  WITH CHECK (app_is_admin());
