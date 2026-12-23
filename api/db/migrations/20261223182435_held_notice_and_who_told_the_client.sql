-- +goose Up
-- #4195 (ADR-0031): the words the Client is to be told are fixed at the
-- Erasure, and an Owner records passing them on. A hold from before this takes
-- its words from the Erasure's own Activity entry.
ALTER TABLE client_erasure_holds ADD COLUMN client_notice text NOT NULL DEFAULT '';
ALTER TABLE client_erasure_holds ADD COLUMN told_at timestamptz;
ALTER TABLE client_erasure_holds ADD COLUMN told_by uuid REFERENCES staff (id);
ALTER TABLE client_erasure_holds
    ADD CONSTRAINT client_erasure_holds_told_has_who_and_when CHECK ((told_at IS NULL) = (told_by IS NULL));

UPDATE client_erasure_holds h SET client_notice = a.diff ->> 'heldNotice'
  FROM activity a
 WHERE a.subject_kind = 'client' AND a.subject_id = h.client_id AND a.action = 'erased' AND a.diff ->> 'heldNotice' IS NOT NULL;

-- +goose Down
ALTER TABLE client_erasure_holds DROP CONSTRAINT client_erasure_holds_told_has_who_and_when;
ALTER TABLE client_erasure_holds DROP COLUMN told_by;
ALTER TABLE client_erasure_holds DROP COLUMN told_at;
ALTER TABLE client_erasure_holds DROP COLUMN client_notice;
