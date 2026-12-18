-- Any infographic row must go before the kind is disallowed again.
DELETE FROM image_assets WHERE kind = 'infographic';
ALTER TABLE image_assets DROP CONSTRAINT image_assets_kind_check;
ALTER TABLE image_assets ADD CONSTRAINT image_assets_kind_check
  CHECK (kind IN ('single', 'carousel_frame', 'quote_card', 'announcement', 'picture', 'render'));
