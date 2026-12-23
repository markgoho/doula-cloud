-- +goose Up
-- #3907 (ADR-0031): finalizing a Practice's Deletion finishes every hold still
-- open, and nobody on Staff does it. finished_by is empty for one DoulaCloud
-- finished; the Activity entry names the actor either way.
ALTER TABLE client_erasure_holds DROP CONSTRAINT client_erasure_holds_finished_has_who_and_when;
ALTER TABLE client_erasure_holds
    ADD CONSTRAINT client_erasure_holds_finished_by_has_when CHECK (finished_by IS NULL OR finished_at IS NOT NULL);

-- +goose Down
ALTER TABLE client_erasure_holds DROP CONSTRAINT client_erasure_holds_finished_by_has_when;
ALTER TABLE client_erasure_holds
    ADD CONSTRAINT client_erasure_holds_finished_has_who_and_when CHECK ((finished_at IS NULL) = (finished_by IS NULL));
