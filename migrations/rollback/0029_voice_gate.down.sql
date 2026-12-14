-- Rollback 0029. The score cannot be recovered: it was dropped, not archived.
-- Pieces come back unchecked and the next check refills the old columns.
ALTER TABLE content_items ADD COLUMN voice_score smallint CHECK (voice_score BETWEEN 0 AND 100);
ALTER TABLE content_items ADD COLUMN voice_band text CHECK (voice_band IN ('on_brand', 'drifting', 'off_brand'));
UPDATE content_items SET voice_checked_at = NULL;
ALTER TABLE content_items DROP COLUMN voice_gate;

CREATE OR REPLACE FUNCTION content_items_set_updated_at() RETURNS trigger AS $$
BEGIN
  IF (to_jsonb(NEW) - 'voice_score' - 'voice_band' - 'voice_checked_at' - 'updated_at')
     = (to_jsonb(OLD) - 'voice_score' - 'voice_band' - 'voice_checked_at' - 'updated_at') THEN
    NEW.updated_at = OLD.updated_at;
  ELSE
    NEW.updated_at = now();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
