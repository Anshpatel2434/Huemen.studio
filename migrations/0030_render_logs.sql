-- A render is not a model call, and the audit trail should not say it was.
--
-- generation_logs is the product-level audit trail (AGENTS.md §3). Logging a
-- browser render as kind 'image' would put it beside calls that cost money at
-- an image provider, and anyone reading the table to answer "what did we spend
-- this month" would be misled. A render costs CPU, not credits.
ALTER TABLE generation_logs DROP CONSTRAINT IF EXISTS generation_logs_kind_check;
ALTER TABLE generation_logs
  ADD CONSTRAINT generation_logs_kind_check
  CHECK (kind IN ('text', 'image', 'render'));
