-- +goose Up
-- previous revision: second_factor_recommendation_closures unused since #4518
-- The two-factor recommendation was withdrawn (#4503); its rows only said who
-- closed the notice.
DROP TABLE second_factor_recommendation_closures;

-- +goose Down
CREATE TABLE second_factor_recommendation_closures (
    practice_id uuid NOT NULL REFERENCES practices (id),
    staff_id    uuid NOT NULL REFERENCES staff (id),
    act         text NOT NULL
                CONSTRAINT second_factor_recommendation_closures_act_known
                CHECK (act IN ('first_value', 'first_invitation', 'stripe_connected')),
    closed_at   timestamptz NOT NULL,
    PRIMARY KEY (practice_id, staff_id, act)
);

GRANT SELECT, INSERT ON second_factor_recommendation_closures TO app_runtime;

ALTER TABLE second_factor_recommendation_closures ENABLE ROW LEVEL SECURITY;

-- A plain practice_id comparison, the shape practice_invitations (00030)
-- uses.
CREATE POLICY second_factor_recommendation_closures_practice_visibility
    ON second_factor_recommendation_closures
    USING (practice_id = NULLIF(current_setting('app.current_practice_id', true), '')::uuid);
