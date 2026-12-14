-- =============================================================================
-- 0029_voice_gate — the check stops returning a score.
--
-- 0012 stored voice_score (0–100) and voice_band (on_brand | drifting |
-- off_brand). The client's own rules forbid both:
--
--   "A check is either measured or read. A read check never returns a number
--    that looks measured."  — 01-operating-rules/judgement-is-not-measurement
--
-- and under Never, "give a score nobody measured". The findings were measured —
-- three exclamation marks in a voice that uses none, 47 words a sentence
-- against a range of 12 to 22 — but the 87 was arithmetic over them, and the
-- three bands were that number with three values. Neither says which thing is
-- wrong, which is the fault the rule names.
--
-- What replaces it is his gate: pass or fail, with the counted findings behind
-- it. No middle band, because a middle band is a score again.
--
-- The old values are not worth translating. A stored 72 cannot be turned back
-- into the findings that produced it, and every piece is re-checked the next
-- time it is opened, so the column is dropped rather than mapped.
-- =============================================================================

ALTER TABLE content_items ADD COLUMN voice_gate text CHECK (voice_gate IN ('pass', 'fail'));

-- A fail is anything counted and wrong by the person's own rule, so every piece
-- that was off brand certainly fails and a drifting one probably does. Rather
-- than guess, every stored verdict is cleared: voice_checked_at goes null with
-- it, which is what the UI reads as "not checked yet".
UPDATE content_items SET voice_checked_at = NULL WHERE voice_score IS NOT NULL;

ALTER TABLE content_items DROP COLUMN voice_score;
ALTER TABLE content_items DROP COLUMN voice_band;

-- The trigger named the dropped columns; same rule, new name. Storing a verdict
-- is still not an edit.
CREATE OR REPLACE FUNCTION content_items_set_updated_at() RETURNS trigger AS $$
BEGIN
  IF (to_jsonb(NEW) - 'voice_gate' - 'voice_checked_at' - 'updated_at')
     = (to_jsonb(OLD) - 'voice_gate' - 'voice_checked_at' - 'updated_at') THEN
    NEW.updated_at = OLD.updated_at;
  ELSE
    NEW.updated_at = now();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
