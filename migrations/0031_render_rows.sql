-- A rendered file gets its own row, like every other image here.
--
-- 0030 put the file on the visual's own design row, which fits a post or a
-- quote card exactly: one design, one image. A carousel breaks it. Eight
-- slides are eight images, and one row cannot hold eight files without a JSON
-- list of keys inside params -- which then has to be dug through to answer
-- "what has been rendered", and leaves orphans behind whenever a piece is
-- edited down to fewer slides.
--
-- So renders move alongside pictures: a child row per file, parent_id naming
-- the design it came from, params->>'frame' which slide it is. The design row
-- goes back to being only a design, which is what it was before. listVisuals
-- already skips kinds that are not designs, so the board is untouched.
ALTER TABLE image_assets DROP CONSTRAINT IF EXISTS image_assets_kind_check;
ALTER TABLE image_assets
  ADD CONSTRAINT image_assets_kind_check
  CHECK (kind IN ('single', 'carousel_frame', 'quote_card', 'announcement', 'picture', 'render'));

-- Files made under 0030 hang off design rows. Their rows are cleared rather
-- than converted: a render is derived from the design and costs seconds to
-- make again, so re-rendering is cheaper and safer than a migration that has
-- to guess a frame number.
UPDATE image_assets SET storage_key = NULL
 WHERE kind <> 'picture' AND parent_id IS NULL AND storage_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS image_assets_render_parent_idx
  ON image_assets (parent_id) WHERE kind = 'render';
