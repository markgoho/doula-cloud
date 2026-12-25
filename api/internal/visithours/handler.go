package visithours

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/staffauth"
)

// Response is an Engagement's hours as Staff read them. A contractor reads
// all of it but Money (ADR-0008).
type Response struct {
	// Balances is empty where no signed Contract holds hours.
	Balances       []carehours.Balance `json:"balances"`
	TellsOvernight bool                `json:"tellsOvernight"`
	Included       bool                `json:"included"`
	Ended          bool                `json:"ended"`
	Doulas         []DoulaHours        `json:"doulas"`
	Visits         []VisitHours        `json:"visits"`
	Missing        []MissingLength     `json:"missing"`
	// Money is there once care has ended with hours unused.
	Money *Money `json:"money,omitempty"`
}

// DoulaHours is what one Doula worked of the hours used.
type DoulaHours struct {
	StaffID string `json:"staffId"`
	Name    string `json:"name"`
	Minutes int64  `json:"minutes"`
}

// VisitHours is one Visit that used hours. At is absent for a Visit with no date.
type VisitHours struct {
	VisitID string         `json:"visitId"`
	StaffID string         `json:"staffId"`
	Name    string         `json:"name"`
	At      *time.Time     `json:"at,omitempty"`
	Minutes int64          `json:"minutes"`
	Kind    carehours.Kind `json:"kind"`
}

// MissingLength is a Visit that was given and has no length recorded.
type MissingLength struct {
	VisitID    string     `json:"visitId"`
	StaffID    string     `json:"staffId"`
	Name       string     `json:"name"`
	At         time.Time  `json:"at"`
	PlannedEnd *time.Time `json:"plannedEnd,omitempty"`
}

// Money is what the hours unused are worth at the Contract's rates, beside
// what was paid and what has gone back. Nothing acts on it. WorthCents is
// absent for hours included with a birth, which have no rate.
type Money struct {
	WorthCents    *int64 `json:"worthCents,omitempty"`
	PaidCents     int64  `json:"paidCents"`
	RefundedCents int64  `json:"refundedCents"`
}

// Handler reads one Engagement's hours. Must be mounted behind
// staffauth.Middleware.
func Handler() apierr.Endpoint[Response] {
	return staffauth.HandlerOf(func(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
		hours, err := Read(r.Context(), c.Tx, c.EngagementID, activity.DepartedStaffName)
		resp := Response{Balances: []carehours.Balance{}, Doulas: []DoulaHours{}, Visits: []VisitHours{}, Missing: []MissingLength{}}
		if err == nil && hours != nil {
			resp.fill(hours)
			if hours.Ended && !c.Reader.IsAmbientContractor() && unused(hours.Balances) {
				resp.Money, err = readMoney(r.Context(), c.Tx, c.EngagementID, hours.Balances)
			}
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, resp)
	}, staffauth.EngagementReach("This Engagement can't be found"))
}

func (r *Response) fill(h *Hours) {
	r.Balances, r.TellsOvernight, r.Included, r.Ended = h.Balances, h.TellsOvernight, h.Included, h.Ended
	place := map[string]int{}
	for _, v := range h.Used {
		r.Visits = append(r.Visits, VisitHours{VisitID: v.ID, StaffID: v.StaffID, Name: v.DoulaName, At: v.At, Minutes: v.Minutes, Kind: v.Kind})
		i, ok := place[v.StaffID]
		if !ok {
			i = len(r.Doulas)
			place[v.StaffID] = i
			r.Doulas = append(r.Doulas, DoulaHours{StaffID: v.StaffID, Name: v.DoulaName})
		}
		r.Doulas[i].Minutes += v.Minutes
	}
	for _, v := range h.Missing {
		r.Missing = append(r.Missing, MissingLength{VisitID: v.ID, StaffID: v.StaffID, Name: v.DoulaName, At: *v.At, PlannedEnd: v.PlannedEnd})
	}
}

func unused(balances []carehours.Balance) bool {
	for _, b := range balances {
		if b.LeftMinutes > 0 {
			return true
		}
	}
	return false
}

func readMoney(ctx context.Context, tx *sql.Tx, engagementID string, balances []carehours.Balance) (*Money, error) {
	var money Money
	var hourly, overnight *int64
	if err := tx.QueryRowContext(ctx,
		`SELECT c.hourly_cents, c.overnight_hourly_cents,
		        COALESCE(sum(ap.amount_cents), 0), COALESCE(sum(ap.refunded_cents), 0)
		   FROM contracts c
		   LEFT JOIN invoices i ON i.contract_id = c.id
		   `+paymentstanding.InvoicePaymentJoin+`
		  WHERE c.engagement_id = $1 AND c.status = 'signed'
		  GROUP BY c.id`, engagementID,
	).Scan(&hourly, &overnight, &money.PaidCents, &money.RefundedCents); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("visithours: read money: %w", err)
	}
	if hourly == nil {
		return &money, nil
	}
	var worth int64
	for _, b := range balances {
		rate := *hourly
		if b.Kind == carehours.Overnight {
			rate = *overnight
		}
		worth += b.WorthLeft(rate)
	}
	money.WorthCents = &worth
	return &money, nil
}
