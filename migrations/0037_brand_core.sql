-- The Personal Brand Core (T9).
--
-- "First the profile, then positioning, voice, effects, look -- which is the
-- design system -- offers, what it sells, pricing, relationships, decisions,
-- history." / "All these things should be made in onboarding every time. Till
-- then it will not work properly." -- 05:58-06:18.
--
-- His own template already names the parts (Personal Brain/_template). Voice,
-- look, facts, offers, knowledge and memory all have homes already. These are
-- the three that had none.

-- 1. CORE.md itself: "read first, every time. One page."
--
-- Kept as jsonb on the profile rather than a table of lines, because it is one
-- page read as a whole and never queried line by line. Its shape, and the
-- passed/candidate/[NEEDS] mark every line carries, live in lib/brand/core.
ALTER TABLE brand_profiles ADD COLUMN core jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 2. relationships/who-may-be-named.md
--
-- "One row per person or company that could appear in a piece. Asked once,
-- kept, used every time. The Judge's question 2 reads this file." So this is
-- not an address book: it is the answer the safety check needs, and the reason
-- a draft can say [CONFIRM: may X be named?] instead of guessing.
CREATE TABLE brand_people (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name          text NOT NULL,
  -- client, partner, former employer, family, mentor, friend -- his list, kept
  -- as free text because a relationship rarely fits one word.
  who_they_are  text NOT NULL DEFAULT '',
  -- His three answers, and no default to "yes": not on the list means not named,
  -- so an unanswered row must not read as permission.
  may_be_named  text NOT NULL DEFAULT 'ask'
                  CHECK (may_be_named IN ('yes', 'no', 'ask')),
  may_be_described boolean NOT NULL DEFAULT false,
  -- "Their own yes on file": for a story about someone else's private life,
  -- money or failure, the person's own yes is not enough.
  their_yes_on  date,
  notes         text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_brand_people ON brand_people (tenant_id, lower(name));

ALTER TABLE brand_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_people FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON brand_people
  USING (tenant_id = app_current_tenant())
  WITH CHECK (tenant_id = app_current_tenant());

CREATE POLICY admin_all ON brand_people
  USING (app_is_admin())
  WITH CHECK (app_is_admin());

-- 3. decisions/decisions.md -- "Decided once, used every time."
--
-- His six subjects are seeded as rows by the onboarding step rather than fixed
-- in a CHECK, because his decision diary (6 December) adds any decision that
-- matters: a price, a position line, a refusal, a platform dropped.
CREATE TABLE brand_decisions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subject     text NOT NULL,
  decision    text NOT NULL DEFAULT '',
  why         text NOT NULL DEFAULT '',
  decided_on  date,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_brand_decisions ON brand_decisions (tenant_id, lower(subject));

ALTER TABLE brand_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE brand_decisions FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON brand_decisions
  USING (tenant_id = app_current_tenant())
  WITH CHECK (tenant_id = app_current_tenant());

CREATE POLICY admin_all ON brand_decisions
  USING (app_is_admin())
  WITH CHECK (app_is_admin());
