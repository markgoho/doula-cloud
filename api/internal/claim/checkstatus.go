package claim

import (
	"context"
	"database/sql"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicebilling"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
)

// Refusals "Check status" gives.
const (
	MsgNotWithPayer       = "Check status works on a sent Claim the payer has not settled"
	MsgPayerUnreachable   = "The payer could not be reached. Try again in a few minutes"
	msgNoStatusCheck      = " does not take claim status checks"
	msgStatusNotEnrolled  = "Your Practice is not enrolled for claim status checks with "
	statusWindowLimitDays = 30
)

// CheckStatusHandler asks the payer, through the clearinghouse, where a sent
// Claim stands. The answer is kept as a file with who asked and when, and
// shows on the Claim. Only a remittance moves the Claim to paid or not paid;
// where one paid nothing and did not say why, the answer settles whether the
// payer denied the Claim or paid it at zero (#3863).
func CheckStatusHandler(client clearinghouse.Client) apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		if refuseRole(w, c.Reader) {
			return
		}
		view, ok := loadForSend(ctx, w, c)
		if !ok || !agreementHolds(ctx, w, c) {
			return
		}
		if view.ClaimStatus.State != StateWithPayer && !view.ClaimStatus.offers(ActionCheckStatus) {
			refuse(w, MsgNotWithPayer)
			return
		}
		payer, _ := payerrates.Must().Payer(view.Lines[0].PayerID)
		if !takesStatusCheck(payer) {
			refuse(w, payer.Name+msgNoStatusCheck)
			return
		}
		today, err := superbill.PracticeToday(ctx, c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		live, err := payerenrollment.ReadyOn(ctx, c.Tx, c.PracticeID, payer, clearinghouse.TransactionClaimStatus, today)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if !live {
			refuse(w, msgStatusNotEnrolled+payer.Name+" yet")
			return
		}
		if !statementHolds(ctx, w, c, view) {
			return
		}
		req, err := buildStatusRequest(ctx, c.Tx, c.PracticeID, view, payer)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		result, err := client.CheckClaimStatus(ctx, req)
		if err != nil {
			apierr.WriteError(w, MsgPayerUnreachable, http.StatusBadGateway)
			return
		}
		if err := recordStatusCheck(ctx, c, view, result); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("engagement not found"), staffauth.PathID("claim", "claimId"))
}

func takesStatusCheck(payer payerrates.Payer) bool {
	return payer.Clearinghouse == nil || payer.Clearinghouse.TransactionSupport.ClaimStatus != payerrates.NotSupported
}

func buildStatusRequest(ctx context.Context, tx *sql.Tx, practiceID string, view View, payer payerrates.Payer) (clearinghouse.ClaimStatusRequest, error) {
	var req clearinghouse.ClaimStatusRequest
	var clientID string
	if err := tx.QueryRowContext(ctx, `SELECT client_id FROM engagements WHERE id = $1`, view.EngagementID).Scan(&clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, wrap(err)
	}
	billing, err := practicebilling.Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, wrap(err)
	}
	sub, err := loadSubscriber(ctx, tx, clientID, view.Lines[0].periodID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return req, err
	}
	person := ""
	for _, l := range view.Lines {
		if l.RenderingNPI != nil && *l.RenderingNPI == billing.NPI {
			person = l.RenderingName
		}
	}
	from := earliestService(view.Lines)
	through := from
	for _, l := range view.Lines {
		through = max(through, l.ServiceDate)
	}
	if first, err := time.Parse(time.DateOnly, from); err == nil {
		through = min(through, first.AddDate(0, 0, statusWindowLimitDays).Format(time.DateOnly))
	}
	return clearinghouse.ClaimStatusRequest{
		PayerID: payer.Clearinghouse.Claims, ProviderNPI: billing.NPI, ProviderOrg: billing.BillingName, ProviderPerson: person,
		MemberID: sub.memberID, Name: sub.name, DateOfBirth: sub.dateOfBirth, Gender: sub.gender,
		From: clearinghouse.Date(from), Through: clearinghouse.Date(through),
	}, nil
}

func recordStatusCheck(ctx context.Context, c staffauth.Call, view View, result clearinghouse.ClaimStatusResult) error {
	var found *clearinghouse.ClaimStatus
	for i := range result.Claims {
		if strings.EqualFold(result.Claims[i].PatientControlNumber, view.PatientControlNumber) {
			found = &result.Claims[i]
			break
		}
	}
	var contents any = map[string]any{"patientControlNumber": view.PatientControlNumber, "found": false}
	if found != nil {
		contents = found
	}
	fileID, _, err := storeFile(ctx, c.Tx, c.PracticeID, fileStatus, "", &c.StaffID, contents, result.Raw)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	var s clearinghouse.ClaimStatus
	if found != nil {
		s = *found
	}
	var effective *string
	if s.EffectiveDate != "" {
		d := string(s.EffectiveDate)
		effective = &d
	}
	if _, err := c.Tx.ExecContext(ctx,
		`INSERT INTO claim_status_checks (practice_id, claim_id, version_id, file_id, checked_by, checked_at, found,
		                                  category_code, status_code, category, status, effective_date, paid_cents, check_number)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, ''), NULLIF($9, ''), NULLIF($10, ''), NULLIF($11, ''), $12::date, $13, NULLIF($14, ''))`,
		c.PracticeID, view.ClaimID, view.VersionID, fileID, c.StaffID, clock.Now(ctx), found != nil,
		s.CategoryCode, s.StatusCode, s.Category, s.Status, effective, s.PaidCents, s.CheckNumber); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	return wrap(engagement.RecordSealedFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimStatusChecked,
		map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffFileID: fileID, "found": found != nil, "category": s.Category, "status": s.Status}))
}
