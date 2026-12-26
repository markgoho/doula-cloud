package claim

import (
	"context"
	"database/sql"
	"errors"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/payerrates"
)

const firstTelehealthVisit = `
SELECT first.day FROM engagements mine
  JOIN practices pr ON pr.id = mine.practice_id
  JOIN engagements e ON e.client_id = mine.client_id
  JOIN visits v ON v.engagement_id = e.id AND v.place = ANY($2)
  CROSS JOIN LATERAL (SELECT (COALESCE(v.started_at, v.scheduled_at, v.created_at) AT TIME ZONE pr.timezone)::date::text AS day) first
  JOIN payer_periods p ON p.engagement_id = e.id AND p.kind = 'medicaid_ffs' AND p.jurisdiction = $3
   AND p.effective_from <= first.day::date AND (p.effective_to IS NULL OR p.effective_to >= first.day::date)
 WHERE mine.id = $1
 ORDER BY first.day LIMIT 1`

// checkTelehealthConsent refuses a line for a Visit by video or phone, at a
// payer that asks for consent, until the Client's record holds one
// written down by the day of the Client's first such Visit under that payer
// (#4071, #4865).
func checkTelehealthConsent(ctx context.Context, tx *sql.Tx, engagementID string, res *Result) error {
	payer, _ := payerrates.Must().Payer(res.Lines[0].PayerID)
	var asked []*Line
	for i := range res.Lines {
		if payer.AsksConsentAt(res.Lines[i].PlaceOfService) {
			asked = append(asked, &res.Lines[i])
		}
	}
	if len(asked) == 0 {
		return nil
	}
	var first string
	if err := tx.QueryRowContext(ctx, firstTelehealthVisit, engagementID, payer.TelehealthConsent.Places, payer.Jurisdiction).Scan(&first); err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	for _, l := range asked {
		if first == "" || l.ServiceDate < first {
			first = l.ServiceDate
		}
	}
	var clientID string
	if err := tx.QueryRowContext(ctx, `SELECT client_id FROM engagements WHERE id = $1`, engagementID).Scan(&clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	consent, err := client.ReadTelehealthConsent(ctx, tx, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	var text string
	switch {
	case consent == nil:
		text = "No telehealth consent on record. " + payer.Name + " asks for it by the first Visit by video or phone, " + friendlyDay(first)
	case consent.NotedOn > first:
		text = "Telehealth consent was first written down " + friendlyDay(consent.NotedOn) + ". " + payer.Name + " asks for it by the first Visit by video or phone, " + friendlyDay(first)
	default:
		return nil
	}
	for _, l := range asked {
		res.add(CodeTelehealthConsentNeeded, text, l.LineID)
	}
	return nil
}
