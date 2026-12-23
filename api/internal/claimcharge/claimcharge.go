// Package claimcharge owns a Practice's customary charge for each service a
// Claim bills (#3705): what the Practice asks for, which a payer may pay less
// than. The expected payment comes from the rates file and never from here.
package claimcharge

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/payerrates"
)

// Charge is the Practice's charge for one unit of one service. AmountCents is
// absent where none is set.
type Charge struct {
	ProcedureCode string   `json:"procedureCode"`
	Modifiers     []string `json:"modifiers"`
	Unit          string   `json:"unit"`
	AmountCents   *int     `json:"amountCents,omitempty"`
}

type key struct{ code, modifiers, unit string }

func (c Charge) key() key {
	return key{c.ProcedureCode, strings.Join(c.Modifiers, " "), c.Unit}
}

// Card is every charge a Practice has set.
type Card map[key]int

// For is the charge for one unit of a service billed under code, and false
// where the Practice has set none.
func (c Card) For(code string, service payerrates.Service) (int, bool) {
	cents, ok := c[key{code, strings.Join(service.Modifiers, " "), service.Unit}]
	return cents, ok
}

// Offered is every service a Claim can bill today, once each: the services of
// the payers in file that DoulaCloud can send a Claim to.
func Offered(file payerrates.File) []Charge {
	offered := []Charge{}
	seen := map[key]bool{}
	for _, payer := range file.Payers {
		if payer.Clearinghouse == nil {
			continue
		}
		for _, service := range payer.Services {
			for _, code := range service.Codes {
				charge := Charge{ProcedureCode: code, Modifiers: append([]string{}, service.Modifiers...), Unit: service.Unit}
				if !seen[charge.key()] {
					seen[charge.key()] = true
					offered = append(offered, charge)
				}
			}
		}
	}
	slices.SortStableFunc(offered, func(a, b Charge) int {
		return strings.Compare(a.ProcedureCode, b.ProcedureCode)
	})
	return offered
}

// Read is the Practice's charges as stored.
func Read(ctx context.Context, tx *sql.Tx, practiceID string) (Card, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT procedure_code, modifiers, unit, amount_cents FROM practice_claim_charges WHERE practice_id = $1`, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("claimcharge: read: %w", err)
	}
	defer func() { _ = rows.Close() }()
	card := Card{}
	for rows.Next() {
		var k key
		var cents int
		if err := rows.Scan(&k.code, &k.modifiers, &k.unit, &cents); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("claimcharge: scan: %w", err)
		}
		card[k] = cents
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("claimcharge: iterate: %w", err)
	}
	return card, nil
}

// Missing is a service with no charge that draft Claims are waiting on.
type Missing struct {
	ProcedureCode string   `json:"procedureCode"`
	Modifiers     []string `json:"modifiers"`
	Unit          string   `json:"unit"`
	DraftClaims   int      `json:"draftClaims"`
}

// draftServices is each draft Claim's services, once each. It enters by the
// Practice's Engagements because no claim table is indexed by Practice. A
// draft withdrawal is left out: it repeats the charge it was filed at. So is an
// erased Client's draft, unless an open hold lets a Claim be sent again.
const draftServices = `
SELECT DISTINCT c.id, l.payer_id, l.service_id, l.procedure_code
  FROM engagements e
  JOIN claims c ON c.engagement_id = e.id
  JOIN claim_versions v ON v.claim_id = c.id AND v.status = 'draft' AND v.frequency_code <> '8'
  JOIN claim_lines l ON l.version_id = v.id
  JOIN clients cl ON cl.id = e.client_id
 WHERE e.practice_id = $1
   AND (cl.standing NOT IN ('erased', 'merged_then_erased')
        OR v.version > 1 AND EXISTS (SELECT 1 FROM client_erasure_holds h WHERE h.client_id = cl.id AND h.finished_at IS NULL))`

// ReadMissing is every service with no charge that a draft Claim bills, once
// each in Offered's order, with how many draft Claims bill it.
func ReadMissing(ctx context.Context, tx *sql.Tx, practiceID string) ([]Missing, error) {
	card, err := Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	rows, err := tx.QueryContext(ctx, draftServices, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("claimcharge: read draft services: %w", err)
	}
	defer func() { _ = rows.Close() }()
	file := payerrates.Must()
	waiting := map[key]map[string]bool{}
	for rows.Next() {
		var claimID, payerID, serviceID, code string
		if err := rows.Scan(&claimID, &payerID, &serviceID, &code); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("claimcharge: scan draft service: %w", err)
		}
		payer, _ := file.Payer(payerID)
		service, _ := payer.Service(serviceID)
		if _, ok := card.For(code, service); ok {
			continue
		}
		k := Charge{ProcedureCode: code, Modifiers: service.Modifiers, Unit: service.Unit}.key()
		if waiting[k] == nil {
			waiting[k] = map[string]bool{}
		}
		waiting[k][claimID] = true
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("claimcharge: iterate draft services: %w", err)
	}
	missing := []Missing{}
	for _, c := range Offered(file) {
		if claims := waiting[c.key()]; len(claims) > 0 {
			missing = append(missing, Missing{ProcedureCode: c.ProcedureCode, Modifiers: c.Modifiers, Unit: c.Unit, DraftClaims: len(claims)})
		}
	}
	return missing, nil
}

type change struct {
	ProcedureCode     string   `json:"procedureCode"`
	Modifiers         []string `json:"modifiers"`
	Unit              string   `json:"unit"`
	AmountCentsBefore *int     `json:"amountCentsBefore"`
	AmountCentsAfter  *int     `json:"amountCentsAfter"`
}

type changeDiff struct {
	Changed []change `json:"changed"`
}

// replace writes what moved between before and after, and one Activity entry
// for all of it. Nothing moved writes nothing.
func replace(ctx context.Context, tx *sql.Tx, practiceID, staffID string, before Card, after []Charge) error {
	var changed []change
	for _, charge := range after {
		k := charge.key()
		var was *int
		if cents, ok := before[k]; ok {
			was = &cents
		}
		if same(was, charge.AmountCents) {
			continue
		}
		if err := store(ctx, tx, practiceID, k, charge.AmountCents); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
		changed = append(changed, change{charge.ProcedureCode, charge.Modifiers, charge.Unit, was, charge.AmountCents})
	}
	if len(changed) == 0 {
		return nil
	}
	if err := activity.RecordPracticeChange(ctx, tx, practiceID, staffID, string(activity.ActionPracticeClaimChargesChanged), changeDiff{changed}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("claimcharge: record change: %w", err)
	}
	return nil
}

func same(a, b *int) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func store(ctx context.Context, tx *sql.Tx, practiceID string, k key, cents *int) error {
	var err error
	if cents == nil {
		_, err = tx.ExecContext(ctx,
			`DELETE FROM practice_claim_charges WHERE practice_id = $1 AND procedure_code = $2 AND modifiers = $3 AND unit = $4`,
			practiceID, k.code, k.modifiers, k.unit)
	} else {
		_, err = tx.ExecContext(ctx,
			`INSERT INTO practice_claim_charges (practice_id, procedure_code, modifiers, unit, amount_cents) VALUES ($1, $2, $3, $4, $5)
			 ON CONFLICT (practice_id, procedure_code, modifiers, unit) DO UPDATE SET amount_cents = EXCLUDED.amount_cents`,
			practiceID, k.code, k.modifiers, k.unit, *cents)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("claimcharge: write: %w", err)
	}
	return nil
}
