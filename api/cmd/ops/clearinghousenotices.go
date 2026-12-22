package main

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/payerrates"
)

const (
	clearinghouseNoticeTo     = "enrollments@stedi.com"
	clearinghouseNoticeCopyTo = "legal@stedi.com"

	clearinghouseNoticesShown = 50
)

const (
	msgNoticeNotFound   = "There is no notice at this address."
	msgNoticeOtherField = "Send only what the notice said. Who sent it comes from your sign-in."
	msgNoticeNotOwed    = "This notice was already recorded, or the consent changed since you opened it. Nothing was recorded. Load the page again."
)

var clearinghouseNoticeFields = map[string]bool{"change": true}

type clearinghouseNoticeRequest struct {
	Change opsapi.ConsentChange `json:"change"`
}

type heldEnrollment struct {
	EnrollmentID    string                         `json:"enrollmentId"`
	PayerID         string                         `json:"payerId"`
	TransactionType string                         `json:"transactionType"`
	Status          clearinghouse.EnrollmentStatus `json:"status"`
}

type owedNotice struct {
	ID, PracticeID, PracticeName string
	ForTesting                   bool
	Change                       opsapi.ConsentChange
	WithdrawnAt                  time.Time
	GivenAgainAt                 *time.Time
	BillingName, NPI, ProviderID string
	Enrollments                  []heldEnrollment
}

func readOwedNotices(ctx context.Context, tx *sql.Tx, noticeID *string, limit int) ([]owedNotice, int, error) {
	var total int
	type row struct {
		owedNotice
		held []byte
	}
	rows, err := queryAll(ctx, tx, func(n *row) []any {
		return []any{&n.ID, &n.PracticeID, &n.PracticeName, &n.ForTesting, &n.Change, &n.WithdrawnAt, &n.GivenAgainAt,
			&n.BillingName, &n.NPI, &n.ProviderID, &n.held, &total}
	}, `SELECT id, practice_id, practice_name, for_testing, change, withdrawn_at, given_again_at,
	           billing_name, npi, provider_id, enrollments, total
	      FROM ops_clearinghouse_notices($1, $2)`, noticeID, limit)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, 0, err
	}
	out := make([]owedNotice, 0, len(rows))
	for _, r := range rows {
		if err := json.Unmarshal(r.held, &r.Enrollments); err != nil {
			// coverage:ignore reason: the function builds this JSON from text columns, so it always decodes
			return nil, 0, fmt.Errorf("decode enrollments: %w", err)
		}
		out = append(out, r.owedNotice)
	}
	return out, total, nil
}

func (n owedNotice) view() opsapi.ClearinghouseNotice {
	v := opsapi.ClearinghouseNotice{
		ID: n.ID, PracticeName: n.PracticeName, ForTesting: n.ForTesting, Change: n.Change, ChangedAt: n.WithdrawnAt,
		To: clearinghouseNoticeTo, CopyTo: clearinghouseNoticeCopyTo,
		Subject: "Designated Provider withdrew consent: " + n.providerName(),
		Body:    n.withdrawnBody(),
	}
	if n.GivenAgainAt != nil {
		v.ChangedAt = *n.GivenAgainAt
		v.Subject = "Designated Provider gave consent again: " + n.providerName()
		v.Body = n.givenAgainBody()
	}
	return v
}

func (n owedNotice) providerName() string {
	if n.BillingName != "" {
		return n.BillingName
	}
	return n.PracticeName
}

func (n owedNotice) providerLines() []string {
	lines := []string{"Provider: " + n.providerName()}
	if n.NPI != "" {
		lines = append(lines, "NPI: "+n.NPI)
	}
	return append(lines, "Stedi provider ID: "+n.ProviderID, "Consent withdrawn: "+businessDay(n.WithdrawnAt))
}

func (n owedNotice) withdrawnBody() string {
	lines := []string{
		"Hello,", "",
		"DoulaCloud is giving you notice under the Payer Enrollment Authorization and section 11 of the Customer Agreement. This Designated Provider has withdrawn consent for Stedi to sign enrollment forms on its behalf.", "",
	}
	lines = append(lines, n.providerLines()...)
	lines = append(lines, "", "Please sign and submit no more enrollment forms for this provider.")
	var cancel, keep []string
	for _, e := range n.Enrollments {
		line := "- " + e.words()
		if e.isWithPayer() {
			keep = append(keep, line)
		} else {
			cancel = append(cancel, line)
		}
	}
	if len(cancel) > 0 {
		lines = append(lines, "", "Please cancel these enrollment requests:")
		lines = append(lines, cancel...)
	}
	if len(keep) > 0 {
		lines = append(lines, "", "Please leave these enrollments as they are:")
		lines = append(lines, keep...)
	}
	return strings.Join(append(lines, "", "Please reply to confirm.", "", "DoulaCloud"), "\n")
}

func (n owedNotice) givenAgainBody() string {
	lines := []string{
		"Hello,", "",
		"This Designated Provider withdrew consent for Stedi to sign enrollment forms on its behalf, and has now given it again.", "",
	}
	lines = append(lines, n.providerLines()...)
	return strings.Join(append(lines, "Consent given again: "+businessDay(*n.GivenAgainAt), "",
		"The Payer Enrollment Authorization applies to this provider again. Please sign and submit the enrollment forms DoulaCloud asks for.", "",
		"Please reply to confirm.", "", "DoulaCloud"), "\n")
}

func (e heldEnrollment) isWithPayer() bool {
	return e.Status == clearinghouse.EnrollmentProvisioning || e.Status == clearinghouse.EnrollmentLive
}

func (e heldEnrollment) words() string {
	payer := e.PayerID
	if p, ok := payerrates.Must().Payer(e.PayerID); ok {
		payer = p.Name
	}
	return fmt.Sprintf("%s (%s, %s)", e.EnrollmentID, payer, strings.ReplaceAll(e.TransactionType, "_", " "))
}

func clearinghouseNoticeList(db *sql.DB) apierr.Endpoint[opsapi.ClearinghouseNotices] {
	return apierr.Respond(func(w apierr.Reply[opsapi.ClearinghouseNotices], r *http.Request) {
		tx, ok := dbtx.BeginReadOnly(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		owed, total, err := readOwedNotices(r.Context(), tx, nil, clearinghouseNoticesShown)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		out := opsapi.ClearinghouseNotices{Total: total, Items: make([]opsapi.ClearinghouseNotice, 0, len(owed))}
		for _, n := range owed {
			out.Items = append(out.Items, n.view())
		}
		w.JSON(http.StatusOK, out)
	})
}

func clearinghouseNoticeSentAct(db *sql.DB) apierr.Endpoint[opsapi.ClearinghouseNoticeSent] {
	return apierr.Respond(func(w apierr.Reply[opsapi.ClearinghouseNoticeSent], r *http.Request) {
		var req clearinghouseNoticeRequest
		requestKey, ok := requestKeyOf(w, r, "notice")
		if !ok || !decodeDeclared(w, r, clearinghouseNoticeFields, msgNoticeOtherField, &req) {
			return
		}
		noticeID := r.PathValue("noticeId")
		if uuid.Validate(noticeID) != nil {
			apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgNoticeNotFound, nil)
			return
		}
		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		op := signedIn(r)
		var prior opsapi.ClearinghouseNoticeSent
		err := tx.QueryRowContext(r.Context(),
			`SELECT details->>'change', created_at FROM operator_acts
			  WHERE operator_id = $1 AND action = $2 AND details->>'noticeId' = $3 AND details->>'requestKey' = $4`,
			op.ID, opsapi.ActClearinghouseNoticeSent, noticeID, requestKey).Scan(&prior.Change, &prior.SentAt)
		if err == nil {
			prior.SentAt = prior.SentAt.UTC()
			w.JSON(http.StatusOK, prior)
			return
		}
		if !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}

		owed, _, err := readOwedNotices(r.Context(), tx, &noticeID, 1)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if len(owed) == 0 || owed[0].Change != req.Change {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgNoticeNotOwed, nil)
			return
		}
		practiceID := owed[0].PracticeID
		now := clock.Now(r.Context()).UTC()
		actID, err := recordAct(r.Context(), tx, op, practiceSubject(practiceID),
			opsapi.ClearinghouseNoticeSentDetails{RequestKey: requestKey, NoticeID: noticeID, Change: req.Change}, nil, now)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		var recorded bool
		if err := tx.QueryRowContext(r.Context(), `SELECT ops_record_clearinghouse_notice($1, $2, $3, $4)`,
			noticeID, req.Change, actID, now).Scan(&recorded); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !recorded {
			// coverage:ignore reason: another change committed between this request's read and its update; the function's own check is what refuses it
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgNoticeNotOwed, nil)
			return
		}
		action := activity.ActionConsentWithdrawalSent
		if req.Change == opsapi.ConsentGivenAgain {
			action = activity.ActionConsentReturnSent
		}
		if !recordPracticeActivity(w, r, tx, practiceID, string(action), actID, nil, now) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.JSON(http.StatusOK, opsapi.ClearinghouseNoticeSent{Change: req.Change, SentAt: now})
	})
}
