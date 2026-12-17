-- T10: the request-to-piece pipeline, recorded on the piece.
--
-- "Request a LinkedIn post: pick a recipe and format, load it, draft it, then
-- judge whether everything is written correctly from the facts, and then
-- ship." -- 07:32-08:14.
--
-- Two columns, for two different questions. `recipe` is stamped the way
-- prompt_version already is, so "which method wrote this" is answerable in
-- SQL a year from now. `pipeline` holds the run: which stages ran, what each
-- decided, and whether one stopped the piece. Without it, "was this judged
-- before it shipped?" has no answer except asking the person who shipped it.

ALTER TABLE content_items
  ADD COLUMN IF NOT EXISTS recipe   text,
  ADD COLUMN IF NOT EXISTS pipeline jsonb;

COMMENT ON COLUMN content_items.recipe IS
  'The System Brain recipe this was written under (brain_files.path), or NULL when none fitted and the format card carried the instruction.';
COMMENT ON COLUMN content_items.pipeline IS
  'The stages this piece went through: [{stage, note, stopped}]. The record of whether it was judged before it shipped.';

-- Finding the pieces that shipped without being judged is the question this
-- table will be asked most often, so it is cheap.
CREATE INDEX IF NOT EXISTS content_items_unjudged_idx
  ON content_items (tenant_id, status)
  WHERE pipeline IS NULL;

-- rollback:
-- DROP INDEX IF EXISTS content_items_unjudged_idx;
-- ALTER TABLE content_items DROP COLUMN IF EXISTS pipeline, DROP COLUMN IF EXISTS recipe;
