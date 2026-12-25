-- +goose Up
-- #4255: how many babies a birth had, and how many of them were born alive
-- where that is not all of them. ADR-0015's amendment holds the rule.
-- 'live_birth' says at least one baby was born alive; babies_born_alive is
-- set only on a mixed outcome, so null means the outcome is true of every
-- baby.
ALTER TABLE engagements ADD COLUMN babies smallint NOT NULL DEFAULT 1;
ALTER TABLE engagements ADD COLUMN babies_born_alive smallint;

ALTER TABLE engagements ADD CONSTRAINT engagements_babies_follow_the_outcome CHECK (
    babies BETWEEN 1 AND 9
    AND (babies = 1 OR (birth_outcome IS NOT NULL AND birth_outcome <> 'unknown'))
    AND (babies_born_alive IS NULL
         OR (birth_outcome IS NOT NULL AND birth_outcome = 'live_birth'
             AND babies_born_alive >= 1 AND babies_born_alive < babies))
);

-- The counts are part of the outcome, so they freeze with it.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION engagements_freeze_outcome() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.client_id IS DISTINCT FROM OLD.client_id
       AND NOT EXISTS (
           SELECT 1 FROM clients
            WHERE id = OLD.client_id
              AND merged_into = NEW.client_id
       ) THEN
        RAISE EXCEPTION 'an Engagement moves between Clients only when the record it belongs to has been merged into the other';
    END IF;
    IF OLD.birth_outcome IS NOT NULL
       AND (NEW.birth_outcome, NEW.pregnancy_ended_on, NEW.babies, NEW.babies_born_alive)
           IS DISTINCT FROM (OLD.birth_outcome, OLD.pregnancy_ended_on, OLD.babies, OLD.babies_born_alive)
       AND coalesce(current_setting('app.allow_outcome_correction', true), '') <> 'on' THEN
        RAISE EXCEPTION 'a recorded birth outcome is frozen; only a Practice Owner may correct it';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION engagements_freeze_outcome() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.client_id IS DISTINCT FROM OLD.client_id
       AND NOT EXISTS (
           SELECT 1 FROM clients
            WHERE id = OLD.client_id
              AND merged_into = NEW.client_id
       ) THEN
        RAISE EXCEPTION 'an Engagement moves between Clients only when the record it belongs to has been merged into the other';
    END IF;
    IF OLD.birth_outcome IS NOT NULL
       AND (NEW.birth_outcome, NEW.pregnancy_ended_on)
           IS DISTINCT FROM (OLD.birth_outcome, OLD.pregnancy_ended_on)
       AND coalesce(current_setting('app.allow_outcome_correction', true), '') <> 'on' THEN
        RAISE EXCEPTION 'a recorded birth outcome is frozen; only a Practice Owner may correct it';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

ALTER TABLE engagements DROP CONSTRAINT engagements_babies_follow_the_outcome;
ALTER TABLE engagements DROP COLUMN babies_born_alive;
ALTER TABLE engagements DROP COLUMN babies;
