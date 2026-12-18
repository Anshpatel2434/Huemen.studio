-- A design system that learns (T7).
--
-- "It can be trainable, and we can tell them they can train the design
-- system." / "That problem is a fundamental problem: our system is not
-- learning at all." -- 03:21-04:06.
--
-- The voice half already works this way: voice_edit_signals counts what a
-- person keeps changing, and at a threshold it becomes a proposal they say yes
-- to (voice_pack_proposals). Nothing changes behind their back. This is the
-- same arrangement for the look, deliberately the same shape rather than a
-- second invention, because the client has to run this product after we leave
-- and one pattern is easier to keep than two.
--
-- `kind` is what was corrected (a tweak name, a layout slot) and `value` is
-- what they corrected it TO. Counting the destination rather than the change
-- is what makes a proposal sayable: "you have set the type size to 110% on
-- four pieces -- make it your default?"
CREATE TABLE design_signals (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind        text NOT NULL,
  value       text NOT NULL,
  count       integer NOT NULL DEFAULT 0,
  -- counting -> proposed -> applied | declined. A declined signal keeps its
  -- row so it is not proposed again the moment it is corrected once more.
  status      text NOT NULL DEFAULT 'counting'
                CHECK (status IN ('counting', 'proposed', 'applied', 'declined')),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_design_signals ON design_signals (tenant_id, kind, value);
CREATE INDEX idx_design_signals_status ON design_signals (tenant_id, status);

ALTER TABLE design_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_signals FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON design_signals
  USING (tenant_id = app_current_tenant())
  WITH CHECK (tenant_id = app_current_tenant());

CREATE POLICY admin_all ON design_signals
  USING (app_is_admin())
  WITH CHECK (app_is_admin());
