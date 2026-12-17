-- The render rows go first: they would break the narrower constraint, and a
-- render is derived work that is re-made in seconds.
DROP INDEX IF EXISTS image_assets_render_parent_idx;
DELETE FROM image_assets WHERE kind = 'render';
ALTER TABLE image_assets DROP CONSTRAINT IF EXISTS image_assets_kind_check;
ALTER TABLE image_assets
  ADD CONSTRAINT image_assets_kind_check
  CHECK (kind IN ('single', 'carousel_frame', 'quote_card', 'announcement', 'picture'));
