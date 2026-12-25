package claim

import (
	"context"
	"database/sql"
	"slices"
	"strings"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/payerrates"
)

const (
	basisOrder   = "standing_order"
	basisWritten = "written_recommendation"
	basisBoth    = "order_and_written"

	// pregnancyRecommendations is the days a recommendation for the
	// Engagement's pregnancy could have been signed: the pregnancy, and the days
	// after it the payer still counts, up to the Client's next one.
	pregnancyRecommendations = `
SELECT e.client_id, COALESCE((mine.day - $2::int)::text, ''),
       COALESCE(LEAST(mine.day + $3::int, (
           SELECT min(COALESCE(o.pregnancy_ended_on, o.due_date)) - $2::int - 1 FROM engagements o
            WHERE o.client_id = e.client_id AND COALESCE(o.pregnancy_ended_on, o.due_date) > mine.day + $2::int))::text, '')
  FROM engagements e CROSS JOIN LATERAL (SELECT COALESCE(e.pregnancy_ended_on, e.due_date) AS day) mine
 WHERE e.id = $1`

	pregnancyVisitDays = `
SELECT DISTINCT held.day::text FROM engagements mine
  JOIN practices pr ON pr.id = mine.practice_id
  JOIN engagements e ON e.client_id = mine.client_id
   AND (e.id = mine.id OR abs(COALESCE(e.pregnancy_ended_on, e.due_date) - COALESCE(mine.pregnancy_ended_on, mine.due_date)) <= $2)
  JOIN visits v ON v.engagement_id = e.id
  CROSS JOIN LATERAL (SELECT (COALESCE(v.started_at, v.scheduled_at, v.created_at) AT TIME ZONE pr.timezone)::date AS day) held
  JOIN payer_periods p ON p.engagement_id = e.id AND p.kind IN ('medicaid_ffs', 'medicaid_managed_care') AND p.jurisdiction = $3
   AND p.effective_from <= held.day AND (p.effective_to IS NULL OR p.effective_to >= held.day)
 WHERE mine.id = $1`
)

// written is the recommendation on record for a pregnancy, if any, and the
// first Visit it has to have been signed by.
type written struct {
	onRecord *client.WrittenRecommendation
	neededBy string
}

func (w written) stands() bool {
	return w.onRecord != nil && w.onRecord.SignedOn <= w.neededBy
}

// readWritten finds the written recommendation for dates no standing order
// covers. It is needed by the first such Visit of the pregnancy: before it, an
// order stood in for the paper.
func readWritten(ctx context.Context, tx *sql.Tx, engagementID string, payer payerrates.Payer, uncovered []string) (written, error) {
	w := written{neededBy: slices.Min(uncovered)}
	rows, err := tx.QueryContext(ctx, pregnancyVisitDays, engagementID, pregnancyWindowDays, payer.Jurisdiction)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return w, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var day string
		if err := rows.Scan(&day); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return w, wrap(err)
		}
		if _, ok := payer.StandingOrderOn(day); !ok {
			w.neededBy = min(w.neededBy, day)
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return w, wrap(err)
	}
	var clientID, from, to string
	if err := tx.QueryRowContext(ctx, pregnancyRecommendations, engagementID, pregnancyWindowDays, payer.WrittenRecommendation.DaysAfter).Scan(&clientID, &from, &to); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return w, wrap(err)
	}
	w.onRecord, err = client.ReadWrittenRecommendation(ctx, tx, clientID, from, to)
	return w, wrap(err)
}

// checkRecommendation refuses each line for care no standing order covers, at a
// payer that asks for a recommendation, until a written one signed in time is on
// record (#4201).
func checkRecommendation(ctx context.Context, tx *sql.Tx, engagementID string, payer payerrates.Payer, res *Result) error {
	if payer.WrittenRecommendation == nil {
		return nil
	}
	var asked []*Line
	var uncovered []string
	for i := range res.Lines {
		if _, ok := payer.StandingOrderOn(res.Lines[i].ServiceDate); !ok {
			asked, uncovered = append(asked, &res.Lines[i]), append(uncovered, res.Lines[i].ServiceDate)
		}
	}
	if len(asked) == 0 {
		return nil
	}
	w, err := readWritten(ctx, tx, engagementID, payer, uncovered)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if w.stands() {
		return nil
	}
	text := "No written recommendation on record for this pregnancy"
	if w.onRecord != nil {
		text = "The written recommendation was signed " + friendlyDay(w.onRecord.SignedOn)
	}
	text += ". " + payer.Name + " asks for one signed by the first Visit no standing order covers, " + friendlyDay(w.neededBy)
	for _, l := range asked {
		res.add(CodeRecommendationNeeded, text, l.LineID)
	}
	return nil
}

// relied is the recommendation a Claim rests on. All nil is none.
type relied struct{ basis, source, writtenID *string }

// recommendationRelied is what the dates of service rest on, recorded on the
// version when it freezes: the statewide standing order in effect that day, or
// the written recommendation, and nothing where a date has neither.
func recommendationRelied(ctx context.Context, tx *sql.Tx, view View) (relied, error) {
	payer, _ := payerrates.Must().Payer(view.Lines[0].PayerID)
	if payer.WrittenRecommendation == nil {
		return relied{}, nil
	}
	pages, uncovered := orderPages(payer, serviceDates(view.Lines))
	basis := basisOrder
	var id *string
	if len(uncovered) > 0 {
		w, err := readWritten(ctx, tx, view.EngagementID, payer, uncovered)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return relied{}, err
		}
		if !w.stands() {
			return relied{}, nil
		}
		basis, id = basisWritten, &w.onRecord.RecommendationID
		if len(uncovered) < len(serviceDates(view.Lines)) {
			basis = basisBoth
		}
		if page := payer.WrittenRecommendation.Source; !slices.Contains(pages, page) {
			pages = append(pages, page)
		}
	}
	source := strings.Join(pages, ", ")
	return relied{basis: &basis, source: &source, writtenID: id}, nil
}

// orderPages is the page of each standing order the dates rest on, once each,
// and the dates that have none.
func orderPages(payer payerrates.Payer, dates []string) (pages, uncovered []string) {
	for _, date := range dates {
		order, ok := payer.StandingOrderOn(date)
		switch {
		case !ok:
			uncovered = append(uncovered, date)
		case !slices.Contains(pages, order.Source):
			pages = append(pages, order.Source)
		}
	}
	return pages, uncovered
}
