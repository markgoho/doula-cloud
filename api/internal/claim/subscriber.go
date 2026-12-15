package claim

import (
	"context"
	"database/sql"
	"errors"
	"strconv"

	"doula-cloud/api/internal/clearinghouse"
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
// last spelled them when an eligibility check said.
func loadSubscriber(ctx context.Context, tx *sql.Tx, clientID, periodID string) (subscriber, error) {
	var s subscriber
	var memberID, sex sql.NullString
	if err := tx.QueryRowContext(ctx, `SELECT member_id, sex FROM payer_periods WHERE id = $1`, periodID).Scan(&memberID, &sex); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return s, wrap(err)
	}
	s.memberID, s.gender = memberID.String, sex.String

	var first, last, dob, line1, line2, city, region, postal sql.NullString
	if err := tx.QueryRowContext(ctx,
		`SELECT given_name, family_name, date_of_birth::text, address_line1, address_line2, address_locality, address_region, address_postal_code
		   FROM clients WHERE id = $1`, clientID).Scan(&first, &last, &dob, &line1, &line2, &city, &region, &postal); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return s, wrap(err)
	}
	s.name = clearinghouse.Person{FirstName: first.String, LastName: last.String}
	s.dateOfBirth = clearinghouse.Date(dob.String)
	s.address = clearinghouse.Address{Line1: line1.String, Line2: line2.String, City: city.String, State: region.String, PostalCode: postal.String}
	var reportedFirst, reportedLast, reportedDOB sql.NullString
	err := tx.QueryRowContext(ctx,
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
