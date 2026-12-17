-- knowledge/ -- the shelf the person owns (T5).
--
-- "Knowledge, which is like memory... I have written it in ours but I have not
-- seen it. We need somewhere our memory can stay. But for now it is an empty
-- file." -- 15:37.
--
-- His own Personal Brain README says what this is, so it is not ours to
-- invent: "What the person adds by hand. Notes, documents, links, research,
-- things they have read and want kept, how their field works, how their
-- company does things. A shelf they own." And the line that separates it from
-- everything else we store: "facts/ is what is true about them, checked;
-- knowledge/ is what they know and want the system to know."
--
-- The columns are his card, field for field:
--
--     Title / Added / Kind / About / Use it for / May be quoted in public
--
-- Per workspace, not per project: a person's shelf follows them across every
-- project in their workspace, the way their voice does. His rule 2 -- "nothing
-- here is shared with any other person's brain" -- is INV-1, so it is RLS and
-- not a WHERE clause.
CREATE TABLE knowledge_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title       text NOT NULL,
  -- His four: "my note | my document | someone else's work | a link".
  -- "theirs" is someone else's work, which rule 4 of the README treats
  -- differently: "a source to cite, never text to reuse".
  kind        text NOT NULL CHECK (kind IN ('note', 'document', 'theirs', 'link')),
  about       text NOT NULL DEFAULT '',
  use_for     text NOT NULL DEFAULT '',
  -- "May be quoted in public: yes | no | ask me". Default 'ask': a shelf item
  -- has not been cleared for print until the person says so, and the quiet
  -- default must be the careful one.
  quotable    text NOT NULL DEFAULT 'ask' CHECK (quotable IN ('yes', 'no', 'ask')),
  -- The note itself, or the link's address in `source`.
  body        text NOT NULL DEFAULT '',
  source      text,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_knowledge_items_tenant ON knowledge_items (tenant_id, updated_at DESC);

ALTER TABLE knowledge_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_items FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON knowledge_items
  USING (tenant_id = app_current_tenant())
  WITH CHECK (tenant_id = app_current_tenant());

CREATE POLICY admin_all ON knowledge_items
  USING (app_is_admin())
  WITH CHECK (app_is_admin());
