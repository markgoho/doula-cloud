// Package sealedread records who read a sealed value: who, when, whose record
// and which fields, never the value (#3995). The readers that hand such a value
// out call Record themselves, so their callers cannot leave it out.
package sealedread

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"slices"

	"doula-cloud/api/internal/clock"
)

// Source is where in the product the values were read from.
type Source string

// The sources. Activity is an Activity list, which records one read a day for
// a reader, a Client and a set of fields.
const (
	Notes            Source = "notes"
	Payer            Source = "payer"
	EligibilityCheck Source = "eligibility_check"
	ClaimToPayer     Source = "claim_to_payer"
	HeldRecords      Source = "held_records"
	Activity         Source = "activity"
	Archive          Source = "archive"
)

// Field names a kind of value that was read.
type Field string

// The fields.
const (
	Note            Field = "note"
	MemberID        Field = "member_id"
	Sex             Field = "sex"
	Name            Field = "name"
	DateOfBirth     Field = "date_of_birth"
	Address         Field = "address"
	PayerSpelling   Field = "payer_spelling"
	PayerName       Field = "payer"
	PayerDates      Field = "payer_dates"
	CoverageOutcome Field = "coverage_outcome"
	PaperClaim      Field = "paper_claim"
	ClaimFile       Field = "claim_file"
)

// RetentionYears is how long a record of a read is kept: the six years of
// 45 CFR 164.316(b)(2)(i).
const RetentionYears = 6

// Fields are every Field a read can name.
func Fields() []Field {
	return []Field{Note, MemberID, Sex, Name, DateOfBirth, Address, PayerSpelling, PayerName, PayerDates, CoverageOutcome, PaperClaim, ClaimFile}
}

// Read is one read of one Client's sealed values. ClientID may be empty where
// EngagementID says whose it is.
type Read struct {
	ClientID     string  `json:"client_id,omitempty"`
	EngagementID string  `json:"engagement_id,omitempty"`
	ClaimID      string  `json:"claim_id,omitempty"`
	Source       Source  `json:"source"`
	Fields       []Field `json:"fields"`
}

// Record writes reads in tx, so none of their values leaves without it. The
// Practice and the reader are the ones the transaction is scoped to; with no
// Staff member there, the reader is DoulaCloud.
func Record(ctx context.Context, tx *sql.Tx, reads ...Read) error {
	if len(reads) == 0 {
		return nil
	}
	for i := range reads {
		fields := slices.Clone(reads[i].Fields)
		slices.Sort(fields)
		reads[i].Fields = slices.Compact(fields)
	}
	rows, err := json.Marshal(reads)
	if err != nil {
		// coverage:ignore reason: a slice of strings always marshals
		return fmt.Errorf("sealedread: marshal: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO sealed_reads (practice_id, client_id, engagement_id, claim_id, staff_id, read_at, source, fields)
		 SELECT NULLIF(current_setting('app.current_practice_id', true), '')::uuid, COALESCE(r.client_id, e.client_id), r.engagement_id, r.claim_id,
		        NULLIF(current_setting('app.current_staff_id', true), '')::uuid, $2, r.source, r.fields
		   FROM jsonb_to_recordset($1::jsonb) AS r(client_id uuid, engagement_id uuid, claim_id uuid, source text, fields text[])
		   LEFT JOIN engagements e ON e.id = r.engagement_id
		 ON CONFLICT DO NOTHING`, string(rows), clock.Now(ctx)); err != nil {
		return fmt.Errorf("sealedread: record: %w", err)
	}
	return nil
}

// Sweeper deletes every record of a read past RetentionYears, at every
// Practice, on the outbox drain's tick as idempotency.Sweeper does.
type Sweeper struct{}

// ProcessPending runs the sweep.
func (Sweeper) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	if _, err := tx.ExecContext(ctx, `SELECT sweep_sealed_reads($1)`, clock.Now(ctx).AddDate(-RetentionYears, 0, 0)); err != nil {
		return fmt.Errorf("sealedread: sweep: %w", err)
	}
	return nil
}
