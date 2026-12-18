-- Infographics (T6).
--
-- "It doesn't make infographics, and we don't have the ability to convert it
-- into infographics, nor do we have the option." -- 04:43
--
-- An infographic is an artboard like the others: a row on image_assets whose
-- params carry the parts a template draws (params.infographic, the shape in
-- lib/visual/infographic). So the only schema change it needs is permission to
-- exist -- the kind check is an allow-list, and 'infographic' was not on it.
--
-- Nothing is rewritten and no row changes. RLS is untouched: image_assets
-- already carries tenant_id and is already isolated.
ALTER TABLE image_assets DROP CONSTRAINT image_assets_kind_check;
ALTER TABLE image_assets ADD CONSTRAINT image_assets_kind_check
  CHECK (kind IN ('single', 'carousel_frame', 'quote_card', 'announcement', 'picture', 'render', 'infographic'));
