package claim

import (
	"context"
	"database/sql"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// ReasonCode is why a Visit cannot be put on a new Claim.
type ReasonCode string

// The reasons a Visit cannot be put on a new Claim, as the picker names them.
const (
	ReasonNotYet           ReasonCode = "not_yet"
	ReasonNotYours         ReasonCode = "not_yours"
	ReasonOnClaim          ReasonCode = "on_claim"
	ReasonOnSuperbill      ReasonCode = "on_superbill"
	ReasonNoPayer          ReasonCode = "no_payer"
	ReasonPayerNotBillable ReasonCode = "payer_not_billable"
)

var reasonWords = map[ReasonCode]string{
	ReasonNotYet:           "This Visit has not happened yet",
	ReasonNotYours:         "Another Doula rendered this Visit",
	ReasonOnClaim:          "Already on a Claim",
	ReasonOnSuperbill:      "Already on a Superbill",
	ReasonNoPayer:          "No Payer covers this date",
	ReasonPayerNotBillable: "DoulaCloud cannot send Claims to this Payer yet",
}

// VisitOption is one Visit of an Engagement and whether a Claim can be drafted
// from it now, with the reason when it cannot.
type VisitOption struct {
	VisitID          string     `json:"visitId"`
	ServiceDate      string     `json:"serviceDate"`
	RenderingStaffID string     `json:"renderingStaffId"`
	RenderingName    string     `json:"renderingName"`
	Minutes          *int       `json:"minutes,omitempty"`
	PayerName        string     `json:"payerName,omitempty"`
	Pickable         bool       `json:"pickable"`
	ReasonCode       ReasonCode `json:"reasonCode,omitempty"`
	Reason           *string    `json:"reason,omitempty"`
}

// VisitsResponse is an Engagement's Visits, newest first.
type VisitsResponse struct {
	Items []VisitOption `json:"items"`
}

type visitFound struct {
	opt    VisitOption
	at     time.Time
	billed *string
}

func loadVisitRows(ctx context.Context, tx *sql.Tx, engagementID string) ([]visitFound, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT v.id, v.staff_id, s.name, COALESCE(v.started_at, v.scheduled_at, v.created_at), v.duration_minutes, b.kind
		   FROM visits v JOIN staff s ON s.id = v.staff_id
		   LEFT JOIN visit_billing_claims b ON b.visit_id = v.id
		  WHERE v.engagement_id = $1
		  ORDER BY COALESCE(v.started_at, v.scheduled_at, v.created_at) DESC, v.id`, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var visits []visitFound
	for rows.Next() {
		var f visitFound
		if err := rows.Scan(&f.opt.VisitID, &f.opt.RenderingStaffID, &f.opt.RenderingName, &f.at, &f.opt.Minutes, &f.billed); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		visits = append(visits, f)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return visits, wrap(rows.Err())
}

// VisitsHandler lists the Engagement's Visits with whether each can go on a
// new Claim, mirroring the refusals PostHandler gives so the picker can say
// why a Visit is not offered.
func VisitsHandler() apierr.Endpoint[VisitsResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[VisitsResponse], r *http.Request, c staffauth.Call) {
		if refuseRole(w, c.Reader) {
			return
		}
		ctx, tx := r.Context(), c.Tx
		facts, err := loadFacts(ctx, tx, c.PracticeID, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		visits, err := loadVisitRows(ctx, tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		file, now := payerrates.Must(), clock.Now(ctx)
		items := make([]VisitOption, 0, len(visits))
		for _, f := range visits {
			opt := f.opt
			opt.ServiceDate = f.at.In(facts.zone).Format(time.DateOnly)
			var code ReasonCode
			switch {
			case f.at.After(now):
				code = ReasonNotYet
			case f.billed != nil && *f.billed == "claim":
				code = ReasonOnClaim
			case f.billed != nil:
				code = ReasonOnSuperbill
			case !c.Reader.IsOwnerOrAdmin() && opt.RenderingStaffID != c.StaffID:
				code = ReasonNotYours
			default:
				period, ok, err := periodOn(ctx, tx, c.EngagementID, opt.ServiceDate)
				if err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					internalError(w)
					return
				}
				if !ok {
					code = ReasonNoPayer
					break
				}
				payer, billable := billablePayer(file, period.kind, period.jurisdiction, period.plan)
				if !billable {
					code = ReasonPayerNotBillable
					break
				}
				opt.PayerName = payer.Name
			}
			if code != "" {
				words := reasonWords[code]
				opt.ReasonCode, opt.Reason = code, &words
			}
			opt.Pickable = code == ""
			items = append(items, opt)
		}
		w.JSON(http.StatusOK, VisitsResponse{Items: items})
	}, staffauth.EngagementReach("engagement not found"))
}
