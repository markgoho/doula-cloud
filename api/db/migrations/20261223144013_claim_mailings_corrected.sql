-- +goose Up
-- #4232: a Claim can be mailed more than once, and a mailing recorded wrongly is
-- corrected by a new row that names the one it corrects. A row is still never
-- changed: the mailings that stand are the rows no other row corrects.
ALTER TABLE claim_paper_filings DROP CONSTRAINT claim_paper_filings_version_id_key;

CREATE INDEX claim_paper_filings_by_version ON claim_paper_filings (version_id);

ALTER TABLE claim_paper_filings ADD COLUMN corrects_id uuid UNIQUE REFERENCES claim_paper_filings (id) ON DELETE CASCADE;

-- +goose Down
DELETE FROM claim_paper_filings f WHERE EXISTS (SELECT 1 FROM claim_paper_filings b WHERE b.version_id = f.version_id AND (b.recorded_at, b.id) > (f.recorded_at, f.id));

ALTER TABLE claim_paper_filings DROP COLUMN corrects_id;

DROP INDEX claim_paper_filings_by_version;

ALTER TABLE claim_paper_filings ADD CONSTRAINT claim_paper_filings_version_id_key UNIQUE (version_id);
