package client

import (
	"context"
	"database/sql"
	"fmt"
)

// The words a payer or the clearinghouse writes about a Claim can repeat what
// the Claim carried, a name or a member ID included. They stay in the clear
// while a hold covers the Claim, since the Client's key is already destroyed,
// and go when nothing does (#4073, ADR-0031). The codes, the amounts and the
// claim numbers beside them stay. claim_submissions.last_error has none of
// them: the adapter writes it from its own sentences and the names of fields.
var payerWordErasures = []string{
	`UPDATE claim_submissions SET problems = '[]' WHERE claim_id = ANY (string_to_array($1, ',')::uuid[]) AND problems <> '[]'`,
	`UPDATE claim_acknowledgments SET messages = without_payer_words(messages)
	  WHERE claim_id = ANY (string_to_array($1, ',')::uuid[]) AND messages <> without_payer_words(messages)`,
	`UPDATE claim_status_checks SET category = NULL, status = NULL
	  WHERE claim_id = ANY (string_to_array($1, ',')::uuid[]) AND (category IS NOT NULL OR status IS NOT NULL)`,
	`UPDATE claim_payer_answers SET spoke_to = NULL, call_reference = NULL, denial_reason = NULL
	  WHERE claim_id = ANY (string_to_array($1, ',')::uuid[]) AND (spoke_to IS NOT NULL OR call_reference IS NOT NULL OR denial_reason IS NOT NULL)`,
	`UPDATE claim_payments SET adjustments = without_payer_words(adjustments)
	  WHERE claim_id = ANY (string_to_array($1, ',')::uuid[]) AND adjustments <> without_payer_words(adjustments)`,
	`UPDATE claim_payment_lines SET adjustments = without_payer_words(adjustments)
	  WHERE payment_id IN (SELECT id FROM claim_payments WHERE claim_id = ANY (string_to_array($1, ',')::uuid[]))
	    AND adjustments <> without_payer_words(adjustments)`,
	`WITH own AS (SELECT array_agg(patient_control_number) AS numbers FROM claim_versions WHERE claim_id = ANY (string_to_array($1, ',')::uuid[]))
	 UPDATE claim_files f SET contents = claim_file_without_words(f.contents, own.numbers) FROM own
	  WHERE claim_file_control_numbers(f.contents) && own.numbers AND f.contents <> claim_file_without_words(f.contents, own.numbers)`,
}

// erasePayerWords empties what payers and the clearinghouse wrote about the
// Client's Claims. With keepHeld, a submitted Claim keeps it under the hold.
func erasePayerWords(ctx context.Context, tx *sql.Tx, clientID string, keepHeld bool) error {
	query := `SELECT c.id FROM claims c JOIN engagements e ON e.id = c.engagement_id WHERE e.client_id = $1`
	if keepHeld {
		query += ` EXCEPT SELECT c.id` + submittedClaimLines
	}
	var claimIDs string
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(string_agg(id::text, ','), '') FROM (`+query+`) own`, clientID).Scan(&claimIDs); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: read claims for payer words: %w", err)
	}
	return erasePayerWordsOf(ctx, tx, claimIDs)
}

// EraseArrivedPayerWords empties what a payer or the clearinghouse wrote about
// a Claim after its Client was erased, unless a hold covers the Claim. A Claim
// still queued at the Erasure stops being held when the clearinghouse refuses
// it, because no payer saw it.
func EraseArrivedPayerWords(ctx context.Context, tx *sql.Tx, claimID string) error {
	erased, held, err := ClaimHeld(ctx, tx, claimID)
	if err != nil || !erased || held {
		return err
	}
	return erasePayerWordsOf(ctx, tx, claimID)
}

func erasePayerWordsOf(ctx context.Context, tx *sql.Tx, claimIDs string) error {
	for _, query := range payerWordErasures {
		if _, err := tx.ExecContext(ctx, query, claimIDs); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("client: erase payer words: %w", err)
		}
	}
	return nil
}
