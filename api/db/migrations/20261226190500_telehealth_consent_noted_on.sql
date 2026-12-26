-- +goose Up
-- #4865: the day a Client's consent to telehealth was first written down, on
-- paper or here. New York Medicaid asks for the note by the first Visit by
-- video or phone, so this is the day a Claim is held to. A row from before the
-- column takes the day it was typed in, the only note it is known to have.
ALTER TABLE telehealth_consents ADD COLUMN noted_on date;

UPDATE telehealth_consents t
   SET noted_on = GREATEST(t.agreed_on, (t.recorded_at AT TIME ZONE p.timezone)::date)
  FROM practices p
 WHERE p.id = t.practice_id;

ALTER TABLE telehealth_consents
    ALTER COLUMN noted_on SET NOT NULL,
    ADD CONSTRAINT telehealth_consents_noted_once_given CHECK (noted_on >= agreed_on);

-- +goose Down
ALTER TABLE telehealth_consents DROP COLUMN noted_on;
