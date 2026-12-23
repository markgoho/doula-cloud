package claim

import (
	"context"
	"database/sql"
	"errors"
	"strconv"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/client"
)

// idempotencyKey is the clearinghouse's key for one send of a version: the
// patient control number for the first version, and the number with the
// version after it for a version filed again under the same number (#3475),
// so the second filing is never mistaken for a retry of the first.
func idempotencyKey(pcn string, version int) string {
	if version <= 1 {
		return pcn
	}
	return pcn + "-" + strconv.Itoa(version)
}

type subscriber struct {
	memberID, gender string
	name             clearinghouse.Person
	dateOfBirth      clearinghouse.Date
	address          clearinghouse.Address
}

// loadSubscriber is who the payer covers: the Payer period's member ID and
// sex, and the Client's name, date of birth and address, spelled as the payer
// last spelled them when an eligibility check said. For an erased Client they
// are the values the Erasure held for this Claim, spelled as it was filed, or
// errClientErased.
func loadSubscriber(ctx context.Context, tx *sql.Tx, claimID, periodID string) (subscriber, error) {
	var s subscriber
	var memberID, sex sql.NullString
	if err := tx.QueryRowContext(ctx, `SELECT member_id, sex FROM payer_periods WHERE id = $1`, periodID).Scan(&memberID, &sex); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return s, wrap(err)
	}
	s.memberID, s.gender = memberID.String, sex.String

	id, err := client.ReadClaimIdentity(ctx, tx, claimID, periodID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return s, wrap(err)
	}
	if id.Erased && !id.Held {
		return s, errClientErased
	}
	s.name = clearinghouse.Person{FirstName: id.GivenName, LastName: id.FamilyName}
	s.dateOfBirth = clearinghouse.Date(id.DateOfBirth)
	s.address = clearinghouse.Address{Line1: id.Line1, Line2: id.Line2, City: id.Locality, State: id.Region, PostalCode: id.PostCode}
	if id.Held {
		return s, nil
	}
	var reportedFirst, reportedLast, reportedDOB sql.NullString
	err = tx.QueryRowContext(ctx,
		`SELECT reported_first_name, reported_last_name, reported_date_of_birth::text FROM eligibility_checks
		  WHERE payer_period_id = $1 AND reported_last_name IS NOT NULL ORDER BY checked_at DESC LIMIT 1`, periodID,
	).Scan(&reportedFirst, &reportedLast, &reportedDOB)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return s, wrap(err)
	}
	if err == nil {
		s.name = clearinghouse.Person{FirstName: reportedFirst.String, LastName: reportedLast.String}
		if reportedDOB.Valid {
			s.dateOfBirth = clearinghouse.Date(reportedDOB.String)
		}
	}
	return s, nil
}
