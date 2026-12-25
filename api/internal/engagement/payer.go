package engagement

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/sealedread"
	"doula-cloud/api/internal/staffauth"
)

// The kinds of Payer an Engagement can carry (#3381). No period at all is
// private pay too; PayerPrivatePay is recorded only to say a Payer ended and
// the Client pays herself from a date.
const (
	PayerPrivatePay      PayerKind = "private_pay"
	PayerMedicaidFFS     PayerKind = "medicaid_ffs"
	PayerMedicaidManaged PayerKind = "medicaid_managed_care"
	PayerTricare         PayerKind = "tricare"
	PayerCommercial      PayerKind = "commercial"
)

// PayerKind is who pays for a stretch of an Engagement's care.
type PayerKind string

// PayerSex is the sex a payer records for the Client: F, M or U for unknown.
type PayerSex string

// The sexes a payer records.
const (
	SexFemale  PayerSex = "F"
	SexMale    PayerSex = "M"
	SexUnknown PayerSex = "U"
)

const (
	maxMemberIDLength       = 64
	fieldPayerKind          = "kind"
	fieldPayerJurisdiction  = "jurisdiction"
	fieldPayerPlan          = "plan"
	fieldPayerMemberID      = "memberId"
	fieldPayerSex           = "sex"
	fieldPayerEffectiveFrom = "effectiveFrom"
	fieldPayerEffectiveTo   = "effectiveTo"
)

// The field refusals of the Payer writes.
const (
	MsgPayerKindUnknown       = "Choose who pays: private pay, Medicaid, Medicaid Managed Care, TRICARE or commercial insurance"
	MsgPayerJurisdictionNeeds = "Choose the state whose Medicaid pays"
	MsgPayerPlanUnknown       = "Choose a plan from the list"
	MsgPayerMemberIDNeeded    = "Enter the member ID exactly as the payer writes it"
	MsgPayerMemberIDInvalid   = "Enter a member ID of 64 letters, numbers or dashes or fewer"
	MsgPayerSexNeeded         = "Choose the sex the payer records for the Client"
	MsgPayerDateNeeded        = "Enter the date as a real date, like 2027-04-23"
	MsgPayerOverlaps          = "Another Payer already covers some of those dates. Change it from a later date, or end it first."
	MsgPayerNotFound          = "Payer not found"
	MsgPayerAlreadyEnded      = "This Payer already has an end date"
	MsgPayerEndsBeforeStart   = "The last day cannot be before the day this Payer starts"
)

// PayerPeriod is one stretch of dates an Engagement's care is paid for by
// one payer. MemberID and Sex are PHI: they travel to Staff who can read the
// Engagement, never into an Activity diff in the clear. Confirmed is true
// only once an Eligibility check has confirmed it (#3467).
type PayerPeriod struct {
	ID            string    `json:"id"`
	Kind          PayerKind `json:"kind"`
	Jurisdiction  string    `json:"jurisdiction,omitempty"`
	Plan          string    `json:"plan,omitempty"`
	PlanName      string    `json:"planName,omitempty"`
	MemberID      string    `json:"memberId,omitempty"`
	Sex           PayerSex  `json:"sex,omitempty"`
	EffectiveFrom string    `json:"effectiveFrom"`
	EffectiveTo   string    `json:"effectiveTo,omitempty"`
	Confirmed     bool      `json:"confirmed"`
	// ConfirmedAt is when the check that confirmed it ran, RFC 3339.
	ConfirmedAt string `json:"confirmedAt,omitempty"`
	// LastCheck is the newest Eligibility check's outcome, or the reason one
	// was not made on the write that answered.
	LastCheck *EligibilityOutcome `json:"lastCheck,omitempty"`
	// CheckOpensOn is the first day an Eligibility check can run, present only
	// while that day is still to come (#3887).
	CheckOpensOn string `json:"checkOpensOn,omitempty"`
}

// PayerRequest records a Payer from EffectiveFrom. Where the Engagement
// already has one open-ended Payer in force on the day before, it is closed
// that day and this one replaces it.
type PayerRequest struct {
	Kind          PayerKind `json:"kind"`
	Jurisdiction  string    `json:"jurisdiction"`
	Plan          string    `json:"plan"`
	MemberID      string    `json:"memberId"`
	Sex           string    `json:"sex"`
	EffectiveFrom string    `json:"effectiveFrom"`
}

// PayerEndRequest names the last day a Payer covers.
type PayerEndRequest struct {
	EffectiveTo string `json:"effectiveTo"`
}

// PayerListResponse is an Engagement's Payer periods, oldest first. An
// Engagement has a handful, so the list is whole.
type PayerListResponse struct {
	Items []PayerPeriod `json:"items"`
}

// PayerOfferResponse is the last Payer the same Client had on another
// Engagement, offered to copy and never copied. Offer is absent when there
// is nothing to offer.
type PayerOfferResponse struct {
	Offer *PayerOffer `json:"offer,omitempty"`
}

// PayerOffer is what a new Engagement may copy from the last one: who pays
// and the member ID, with the sex the payer records beside it.
type PayerOffer struct {
	Kind         PayerKind `json:"kind"`
	Jurisdiction string    `json:"jurisdiction,omitempty"`
	Plan         string    `json:"plan,omitempty"`
	PlanName     string    `json:"planName,omitempty"`
	MemberID     string    `json:"memberId"`
	Sex          PayerSex  `json:"sex,omitempty"`
}

const payerColumns = `p.id, p.kind, p.jurisdiction, p.plan, p.member_id, p.sex,
	p.effective_from::text, p.effective_to::text, p.confirmed_by_check_id IS NOT NULL,
	(SELECT to_char(c.checked_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM eligibility_checks c WHERE c.id = p.confirmed_by_check_id)`

type payerScanner interface{ Scan(dest ...any) error }

func scanPayerPeriod(row payerScanner) (PayerPeriod, error) {
	var p PayerPeriod
	var jurisdiction, plan, memberID, sex, to, confirmedAt sql.NullString
	if err := row.Scan(&p.ID, &p.Kind, &jurisdiction, &plan, &memberID, &sex, &p.EffectiveFrom, &to, &p.Confirmed, &confirmedAt); err != nil {
		return PayerPeriod{}, fmt.Errorf("engagement: scan payer period: %w", err)
	}
	p.Jurisdiction, p.Plan, p.MemberID, p.Sex, p.EffectiveTo = jurisdiction.String, plan.String, memberID.String, PayerSex(sex.String), to.String
	p.ConfirmedAt = confirmedAt.String
	p.PlanName = payerPlanName(p.Plan)
	return p, nil
}

// recordPayerRead records that a reader was given an Engagement's member ID and
// the sex the payer records, where there is one to give.
func recordPayerRead(ctx context.Context, tx *sql.Tx, engagementID string, periods ...PayerPeriod) error {
	if !slices.ContainsFunc(periods, func(p PayerPeriod) bool { return p.MemberID != "" || p.Sex != "" }) {
		return nil
	}
	if err := sealedread.Record(ctx, tx, sealedread.Read{EngagementID: engagementID, Source: sealedread.Payer,
		Fields: []sealedread.Field{sealedread.MemberID, sealedread.Sex}}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("engagement: %w", err)
	}
	return nil
}

// payerPlanName is the rates file's name for a plan id, "" for none or one
// the file no longer holds.
func payerPlanName(plan string) string {
	if plan == "" {
		return ""
	}
	payer, ok := payerrates.Must().Payer(plan)
	if !ok {
		return ""
	}
	return payer.Name
}

// payerLabel names who pays in a sentence: the plan's own name where the
// period has one, otherwise the kind.
func payerLabel(kind, plan string) string {
	if name := payerPlanName(plan); name != "" {
		return name
	}
	switch PayerKind(kind) {
	case PayerMedicaidFFS:
		return "Medicaid"
	case PayerMedicaidManaged:
		return "Medicaid Managed Care"
	case PayerTricare:
		return "TRICARE"
	case PayerCommercial:
		return "Commercial insurance"
	case PayerPrivatePay:
	}
	return "Private pay"
}

// ListPayerHandler lists an Engagement's Payer periods for anyone who can
// reach the Engagement (a contractor Doula only while attached, ADR-0008).
func ListPayerHandler() apierr.Endpoint[PayerListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[PayerListResponse], r *http.Request, c staffauth.Call) {
		items, err := listPayerPeriods(r.Context(), c.Tx, c.PracticeID, c.EngagementID)
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, PayerListResponse{Items: items})
	}, staffauth.EngagementReach("Engagement not found"))
}

func listPayerPeriods(ctx context.Context, tx *sql.Tx, practiceID, engagementID string) ([]PayerPeriod, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT `+payerColumns+` FROM payer_periods p WHERE p.engagement_id = $1 ORDER BY p.effective_from`, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("engagement: list payer periods: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []PayerPeriod{}
	for rows.Next() {
		p, err := scanPayerPeriod(rows)
		if err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, err
		}
		items = append(items, p)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("engagement: list payer periods: %w", err)
	}
	_ = rows.Close()
	if err := recordPayerRead(ctx, tx, engagementID, items...); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	today, err := practiceToday(ctx, tx, practiceID)
	if err != nil {
		return nil, err
	}
	for i := range items {
		items[i].CheckOpensOn = checkOpensOn(today, items[i])
		o, ok, err := lastCheck(ctx, tx, items[i])
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		if ok {
			items[i].LastCheck = &o
		}
	}
	return items, nil
}

// RecordPayerHandler records a Payer on an Engagement from a date, or
// changes it from that date when one open-ended Payer is in force on the
// day before (#3466). Who may: refuseFactWrite, the gate every other
// Engagement fact uses; the Client writes nothing. A record on an erased
// Client is refused, because the Activity entry is sealed under a key she no
// longer has.
//
// payer_recorded or payer_changed is sealed under the Client's key. After a
// Medicaid, Managed Care or TRICARE Payer is written the Eligibility check
// is asked for (requestEligibilityCheck, #3467).
func RecordPayerHandler(e *Eligibility) apierr.Endpoint[PayerPeriod] {
	return staffauth.HandlerOf(func(w apierr.Reply[PayerPeriod], r *http.Request, c staffauth.Call) {
		if refuseFactWrite(w, c.Reader, "A contractor Doula cannot record who pays for this care") {
			return
		}
		var req PayerRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		period, from, details := validatePayerRequest(req)
		if len(details) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "Check the Payer and try again", details)
			return
		}
		if !clientstanding.ActRecordPayer.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
			return
		}
		clientID, ok := lockEngagementClient(w, r, c)
		if !ok {
			// coverage:ignore reason: lockEngagementClient has already written the 500; only a DB failure reaches it
			return
		}
		// A 500 still commits, so the zone is read before anything is written.
		today, err := practiceToday(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		before, hadBefore, err := openPayerEndingBefore(r.Context(), c.Tx, c.EngagementID, from)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if hadBefore {
			day := from.AddDate(0, 0, -1).Format(time.DateOnly)
			if _, err := c.Tx.ExecContext(r.Context(), `UPDATE payer_periods SET effective_to = $1::date WHERE id = $2`, day, before.ID); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			before.EffectiveTo = day
		}
		if overlapsAnyPayer(r.Context(), c.Tx, c.EngagementID, from) {
			apierr.WriteError(w, MsgPayerOverlaps, http.StatusConflict)
			return
		}

		if err := c.Tx.QueryRowContext(r.Context(),
			`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from, created_by)
			 VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), NULLIF($6, ''), NULLIF($7, ''), $8::date, $9)
			 RETURNING id`,
			c.PracticeID, c.EngagementID, period.Kind, period.Jurisdiction, period.Plan, period.MemberID, period.Sex, period.EffectiveFrom, c.StaffID,
		).Scan(&period.ID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		period.PlanName = payerPlanName(period.Plan)

		action := activity.ActionPayerRecorded
		diff := map[string]any{diffAfter: payerDiff(period)}
		if hadBefore {
			action = activity.ActionPayerChanged
			diff["before"] = payerDiff(before)
		}
		if err := recordSealedFact(r.Context(), c.Tx, c.PracticeID, c.EngagementID, clientID, c.StaffID, action, diff); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		period, err = afterPayerWrite(r.Context(), e, c, clientID, period)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		period.CheckOpensOn = checkOpensOn(today, period)
		w.JSON(http.StatusCreated, period)
	}, staffauth.Engagement())
}

// EndPayerHandler gives an open-ended Payer its last day (#3466), under the
// same gate and the same standing rule as recording one.
func EndPayerHandler() apierr.Endpoint[PayerPeriod] {
	return staffauth.HandlerOf(func(w apierr.Reply[PayerPeriod], r *http.Request, c staffauth.Call) {
		if refuseFactWrite(w, c.Reader, "A contractor Doula cannot end who pays for this care") {
			return
		}
		var req PayerEndRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		to, err := time.Parse(time.DateOnly, strings.TrimSpace(req.EffectiveTo))
		if err != nil {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldPayerEffectiveTo, MsgPayerDateNeeded)
			return
		}
		clientID, period, ok := lockPayerPeriod(w, r, c)
		if !ok {
			return
		}
		if period.EffectiveTo != "" {
			apierr.WriteError(w, MsgPayerAlreadyEnded, http.StatusConflict)
			return
		}
		if to.Format(time.DateOnly) < period.EffectiveFrom {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldPayerEffectiveTo, MsgPayerEndsBeforeStart)
			return
		}
		period.EffectiveTo = to.Format(time.DateOnly)
		today, err := practiceToday(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		period.CheckOpensOn = checkOpensOn(today, period)
		if _, err := c.Tx.ExecContext(r.Context(), `UPDATE payer_periods SET effective_to = $1::date WHERE id = $2`, period.EffectiveTo, period.ID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := recordSealedFact(r.Context(), c.Tx, c.PracticeID, c.EngagementID, clientID, c.StaffID, activity.ActionPayerEnded,
			map[string]any{diffAfter: payerDiff(period)}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := recordPayerRead(r.Context(), c.Tx, c.EngagementID, period); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, period)
	}, staffauth.Engagement(), staffauth.PathID("payer period", "periodId"))
}

// PayerOfferHandler offers the last Payer the same Client had on another
// Engagement, so a returning Client's member ID is not retyped. It copies
// nothing: the Staff member records it, or does not.
func PayerOfferHandler() apierr.Endpoint[PayerOfferResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[PayerOfferResponse], r *http.Request, c staffauth.Call) {
		if refuseFactWrite(w, c.Reader, "A contractor Doula cannot record who pays for this care") {
			return
		}
		var offer PayerOffer
		var jurisdiction, plan, sex sql.NullString
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT p.kind, p.jurisdiction, p.plan, p.member_id, p.sex
			   FROM payer_periods p
			   JOIN engagements other ON other.id = p.engagement_id
			   JOIN engagements this ON this.client_id = other.client_id
			  WHERE this.id = $1 AND other.id <> this.id AND p.member_id IS NOT NULL
			  ORDER BY p.effective_from DESC, p.created_at DESC
			  LIMIT 1`, c.EngagementID,
		).Scan(&offer.Kind, &jurisdiction, &plan, &offer.MemberID, &sex)
		if errors.Is(err, sql.ErrNoRows) {
			w.JSON(http.StatusOK, PayerOfferResponse{})
			return
		}
		if err == nil {
			err = recordPayerRead(r.Context(), c.Tx, c.EngagementID, PayerPeriod{MemberID: offer.MemberID})
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		offer.Jurisdiction, offer.Plan, offer.Sex = jurisdiction.String, plan.String, PayerSex(sex.String)
		offer.PlanName = payerPlanName(offer.Plan)
		w.JSON(http.StatusOK, PayerOfferResponse{Offer: &offer})
	}, staffauth.Engagement())
}

// lockPayerPeriod is what a write on one existing Payer period starts with:
// the Client's standing, the Engagement lock and the period itself locked.
func lockPayerPeriod(w http.ResponseWriter, r *http.Request, c staffauth.Call) (string, PayerPeriod, bool) {
	if !clientstanding.ActRecordPayer.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
		return "", PayerPeriod{}, false
	}
	clientID, ok := lockEngagementClient(w, r, c)
	if !ok {
		// coverage:ignore reason: lockEngagementClient has already written the 500; only a DB failure reaches it
		return "", PayerPeriod{}, false
	}
	period, err := scanPayerPeriod(c.Tx.QueryRowContext(r.Context(),
		`SELECT `+payerColumns+` FROM payer_periods p WHERE p.id = $1 AND p.engagement_id = $2 FOR UPDATE`,
		c.ID("periodId"), c.EngagementID))
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, MsgPayerNotFound, http.StatusNotFound)
		return "", PayerPeriod{}, false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", PayerPeriod{}, false
	}
	return clientID, period, true
}

// lockEngagementClient locks the Engagement row, which serializes two
// writers on one Engagement's Payers, and returns its Client.
func lockEngagementClient(w http.ResponseWriter, r *http.Request, c staffauth.Call) (string, bool) {
	var clientID string
	err := c.Tx.QueryRowContext(r.Context(),
		`SELECT client_id FROM engagements WHERE id = $1 AND practice_id = $2 FOR UPDATE`,
		c.EngagementID, c.PracticeID).Scan(&clientID)
	if err != nil {
		// coverage:ignore reason: staffauth.Engagement has already 404ed an Engagement that is not here, so only a DB failure reaches this
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", false
	}
	return clientID, true
}

// openPayerEndingBefore finds the open-ended Payer that is in force on the
// day before from, the one a change from that date closes.
func openPayerEndingBefore(ctx context.Context, tx *sql.Tx, engagementID string, from time.Time) (PayerPeriod, bool, error) {
	p, err := scanPayerPeriod(tx.QueryRowContext(ctx,
		`SELECT `+payerColumns+` FROM payer_periods p
		  WHERE p.engagement_id = $1 AND p.effective_to IS NULL AND p.effective_from < $2::date`,
		engagementID, from.Format(time.DateOnly)))
	if errors.Is(err, sql.ErrNoRows) {
		return PayerPeriod{}, false, nil
	}
	return p, err == nil, err
}

// overlapsAnyPayer is the handler's own reading of what the database's
// EXCLUDE constraint refuses, so the answer is a sentence and not a 500.
func overlapsAnyPayer(ctx context.Context, tx *sql.Tx, engagementID string, from time.Time) bool {
	var n int
	_ = tx.QueryRowContext(ctx,
		`SELECT count(*) FROM payer_periods
		  WHERE engagement_id = $1 AND daterange(effective_from, effective_to, '[]') && daterange($2::date, NULL, '[]')`,
		engagementID, from.Format(time.DateOnly)).Scan(&n)
	return n > 0
}

func payerDiff(p PayerPeriod) map[string]any {
	return map[string]any{
		"payerPeriodId": p.ID, "kind": p.Kind, "jurisdiction": p.Jurisdiction, "plan": p.Plan,
		"memberId": p.MemberID, "sex": p.Sex, "effectiveFrom": p.EffectiveFrom, "effectiveTo": p.EffectiveTo,
	}
}

// validatePayerRequest normalizes a request into the period it would
// record, or the field refusals that say why not.
func validatePayerRequest(req PayerRequest) (PayerPeriod, time.Time, map[string]string) {
	details := map[string]string{}
	p := PayerPeriod{Kind: PayerKind(strings.TrimSpace(string(req.Kind)))}
	from, err := time.Parse(time.DateOnly, strings.TrimSpace(req.EffectiveFrom))
	if err != nil {
		details[fieldPayerEffectiveFrom] = MsgPayerDateNeeded
	}
	p.EffectiveFrom = from.Format(time.DateOnly)

	switch p.Kind {
	case PayerPrivatePay:
		return p, from, details
	case PayerMedicaidFFS, PayerMedicaidManaged:
		validateMedicaid(&p, req, details)
	case PayerTricare:
	case PayerCommercial:
		p.Plan = strings.TrimSpace(req.Plan)
		if p.Plan != "" && !planIsKind(p.Plan, payerrates.KindCommercial, "") {
			details[fieldPayerPlan] = MsgPayerPlanUnknown
		}
	default:
		details[fieldPayerKind] = MsgPayerKindUnknown
		return p, from, details
	}

	p.MemberID = strings.TrimSpace(req.MemberID)
	switch {
	case p.MemberID == "":
		details[fieldPayerMemberID] = MsgPayerMemberIDNeeded
	case len(p.MemberID) > maxMemberIDLength || strings.IndexFunc(p.MemberID, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '-' }) >= 0:
		details[fieldPayerMemberID] = MsgPayerMemberIDInvalid
	}
	p.Sex = PayerSex(strings.TrimSpace(req.Sex))
	if p.Sex != SexFemale && p.Sex != SexMale && p.Sex != SexUnknown {
		details[fieldPayerSex] = MsgPayerSexNeeded
	}
	return p, from, details
}

func validateMedicaid(p *PayerPeriod, req PayerRequest, details map[string]string) {
	file := payerrates.Must()
	p.Jurisdiction = strings.ToUpper(strings.TrimSpace(req.Jurisdiction))
	program, ok := file.Medicaid(p.Jurisdiction)
	if !ok {
		details[fieldPayerJurisdiction] = MsgPayerJurisdictionNeeds
		return
	}
	p.Plan = strings.TrimSpace(req.Plan)
	switch {
	case p.Kind == PayerMedicaidFFS && p.Plan == "":
		p.Plan = program.ID
	case p.Kind == PayerMedicaidFFS && p.Plan != program.ID:
		details[fieldPayerPlan] = MsgPayerPlanUnknown
	case p.Kind == PayerMedicaidManaged && p.Plan != "" && !planIsKind(p.Plan, payerrates.KindManagedCare, p.Jurisdiction):
		details[fieldPayerPlan] = MsgPayerPlanUnknown
	}
}

// planIsKind is true when the rates file holds id as a payer of kind, in
// jurisdiction when one is named.
func planIsKind(id string, kind payerrates.Kind, jurisdiction string) bool {
	payer, ok := payerrates.Must().Payer(id)
	return ok && payer.Kind == kind && (jurisdiction == "" || payer.Jurisdiction == jurisdiction)
}
