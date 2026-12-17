-- Renders logged meanwhile would break the narrower constraint, so they are
-- removed first: they are an audit trail of work that cost nothing, and the
-- alternative is a rollback that cannot run.
DELETE FROM generation_logs WHERE kind = 'render';
ALTER TABLE generation_logs DROP CONSTRAINT IF EXISTS generation_logs_kind_check;
ALTER TABLE generation_logs
  ADD CONSTRAINT generation_logs_kind_check
  CHECK (kind IN ('text', 'image'));
