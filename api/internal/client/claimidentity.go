package client

import (
	"context"
	"database/sql"
	"fmt"

	"doula-cloud/api/internal/sealedread"
)

// ClaimIdentity is who a Claim tells the payer its Client is. Held is true
// where the Client is erased and an open hold covers the Claim: the values are
// then the held ones, with the name and date of birth as the Claim was filed:
// the payer's own spelling where it had given one. Erased without Held has no
// values at all, never the redacted ones.
type ClaimIdentity struct {
	Erased, Held                             bool
	MemberID, Sex                            string
	GivenName, FamilyName, DateOfBirth       string
	Line1, Line2, Locality, Region, PostCode string
}

const claimIdentityQuery = `
SELECT cl.standing IN ('erased', 'merged_then_erased'), COALESCE(h.covers, false),
       COALESCE((SELECT p.member_id FROM payer_periods p WHERE p.id = $3 AND (live.is OR h.covers)), ''),
       COALESCE((SELECT p.sex FROM payer_periods p WHERE p.id = $3 AND (live.is OR h.covers)), ''),
       COALESCE(CASE WHEN filed.id IS NOT NULL THEN filed.reported_first_name WHEN h.covers THEN h.given_name WHEN NOT live.is THEN NULL ELSE cl.given_name END, ''),
       COALESCE(CASE WHEN filed.id IS NOT NULL THEN filed.reported_last_name WHEN h.covers THEN h.family_name WHEN NOT live.is THEN NULL ELSE cl.family_name END, ''),
       COALESCE((CASE WHEN h.covers THEN COALESCE(filed.reported_date_of_birth, h.date_of_birth) WHEN NOT live.is THEN NULL ELSE cl.date_of_birth END)::text, ''),
       COALESCE(CASE WHEN h.covers THEN h.address_line1 WHEN NOT live.is THEN NULL ELSE cl.address_line1 END, ''),
       COALESCE(CASE WHEN h.covers THEN h.address_line2 WHEN NOT live.is THEN NULL ELSE cl.address_line2 END, ''),
       COALESCE(CASE WHEN h.covers THEN h.address_locality WHEN NOT live.is THEN NULL ELSE cl.address_locality END, ''),
       COALESCE(CASE WHEN h.covers THEN h.address_region WHEN NOT live.is THEN NULL ELSE cl.address_region END, ''),
       COALESCE(CASE WHEN h.covers THEN h.address_postal_code WHEN NOT live.is THEN NULL ELSE cl.address_postal_code END, '')
  FROM clients cl
 CROSS JOIN LATERAL (SELECT cl.standing NOT IN ('erased', 'merged_then_erased') AS is) live
  LEFT JOIN LATERAL (
       SELECT held.*, true AS covers FROM client_erasure_holds held
        WHERE held.client_id = cl.id AND held.finished_at IS NULL AND NOT live.is
          AND EXISTS (SELECT 1 ` + submittedClaimLines + ` AND c.id = $2)) h ON true
  LEFT JOIN LATERAL (
       SELECT k.* FROM eligibility_checks k JOIN (` + filedSpellings + `) f ON f.id = k.id
        WHERE h.covers AND f.claim_id = $2 AND f.payer_period_id = $3) filed ON true
 WHERE cl.id = $1`

// ReadClaimIdentity reads who a Claim's Client is to the payer of the Payer
// period, to put the Claim to that payer, and records the read (sealedread).
// The standing and the values come from one statement, so an Erasure running
// beside it cannot leave a redacted name in them.
func ReadClaimIdentity(ctx context.Context, tx *sql.Tx, claimID, periodID string) (ClaimIdentity, error) {
	var id ClaimIdentity
	clientID, _, err := claimClient(ctx, tx, claimID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return id, err
	}
	if err := tx.QueryRowContext(ctx, claimIdentityQuery, clientID, claimID, periodID).Scan(&id.Erased, &id.Held, &id.MemberID, &id.Sex, &id.GivenName, &id.FamilyName, &id.DateOfBirth,
		&id.Line1, &id.Line2, &id.Locality, &id.Region, &id.PostCode); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return id, fmt.Errorf("client: read claim identity: %w", err)
	}
	if id.Erased && !id.Held {
		return id, nil
	}
	if err := sealedread.Record(ctx, tx, sealedread.Read{ClientID: clientID, ClaimID: claimID, Source: sealedread.ClaimToPayer,
		Fields: []sealedread.Field{sealedread.MemberID, sealedread.Sex, sealedread.Name, sealedread.DateOfBirth, sealedread.Address}}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return id, fmt.Errorf("client: %w", err)
	}
	return id, nil
}

// ClaimAddressGaps names the parts of a live Client's address a Claim cannot
// go without that are blank. It is empty for an erased one.
func ClaimAddressGaps(ctx context.Context, tx *sql.Tx, claimID string) ([]string, error) {
	var line, locality, region bool
	if err := tx.QueryRowContext(ctx,
		`SELECT live.is AND btrim(COALESCE(cl.address_line1, '')) = '', live.is AND btrim(COALESCE(cl.address_locality, '')) = '', live.is AND btrim(COALESCE(cl.address_region, '')) = ''
		   FROM claims c JOIN engagements e ON e.id = c.engagement_id JOIN clients cl ON cl.id = e.client_id
		  CROSS JOIN LATERAL (SELECT cl.standing NOT IN ('erased', 'merged_then_erased') AS is) live
		  WHERE c.id = $1`, claimID).Scan(&line, &locality, &region); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read claim address: %w", err)
	}
	var gaps []string
	for _, part := range [...]struct {
		blank bool
		name  string
	}{{line, "street"}, {locality, "city"}, {region, "state"}} {
		if part.blank {
			gaps = append(gaps, part.name)
		}
	}
	return gaps, nil
}

// ClaimHeld is whether a Claim's Client is erased, and whether an open hold
// covers the Claim. It reads none of the held values.
func ClaimHeld(ctx context.Context, tx *sql.Tx, claimID string) (erased, held bool, err error) {
	clientID, erased, err := claimClient(ctx, tx, claimID)
	if err != nil || !erased {
		return false, false, err
	}
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM client_erasure_holds WHERE client_id = $1 AND finished_at IS NULL)
		AND EXISTS (SELECT 1 `+submittedClaimLines+` AND c.id = $2)`, clientID, claimID).Scan(&held); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, false, fmt.Errorf("client: read whether a Claim is held: %w", err)
	}
	return true, held, nil
}

func claimClient(ctx context.Context, tx *sql.Tx, claimID string) (clientID string, erased bool, err error) {
	if err := tx.QueryRowContext(ctx,
		`SELECT cl.id, cl.standing IN ('erased', 'merged_then_erased')
		   FROM claims c JOIN engagements e ON e.id = c.engagement_id JOIN clients cl ON cl.id = e.client_id
		  WHERE c.id = $1`, claimID).Scan(&clientID, &erased); err != nil {
		// coverage:ignore reason: the caller has just read the Claim, so only a DB failure reaches this
		return "", false, fmt.Errorf("client: read a Claim's Client: %w", err)
	}
	return clientID, erased, nil
}
