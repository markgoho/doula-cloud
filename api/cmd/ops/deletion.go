package main

import (
	"database/sql"
	"encoding/json/v2"
	"errors"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/practicedeletion"
)

const (
	msgDeletionNotForTesting = "This Practice is not for testing, so it cannot be deleted from here. Mark it for testing first if it is a test Practice."
	msgDeletionPending       = "This Practice is already set to be deleted, so nothing has changed."
	msgDeletionUnsettled     = "This Practice has unsettled Invoices, so it cannot be deleted. They must be settled or voided first."
	msgDeletionRaced         = "This Practice changed while its deletion was being started, so nothing has changed. Check the Practice again."
	msgDeletionOtherField    = "Send no fields. Who starts the deletion comes from your sign-in."
)

type deletionView struct {
	PracticeName         string     `json:"practiceName"`
	ForTesting           bool       `json:"forTesting"`
	Pending              bool       `json:"pending"`
	FinalizeAt           *time.Time `json:"finalizeAt,omitempty"`
	HasUnsettledInvoices bool       `json:"hasUnsettledInvoices"`
}

type deletionResult struct {
	PracticeName string    `json:"practiceName"`
	FinalizeAt   time.Time `json:"finalizeAt"`
}

type deletionActDetails struct {
	RequestKey string    `json:"requestKey"`
	FinalizeAt time.Time `json:"finalizeAt"`
}

// beginDeletion opens the transaction and reads the Practice's deletion
// facts, answering 404 or 500 itself when it cannot; the caller rolls back.
func beginDeletion(w http.ResponseWriter, r *http.Request, db *sql.DB, practiceID string) (*sql.Tx, deletionView, bool) {
	var v deletionView
	tx, ok := dbtx.Begin(w, r, db)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return nil, v, false
	}
	var standing string
	var finalizeAt sql.NullTime
	err := tx.QueryRowContext(r.Context(),
		`SELECT practice_name, for_testing, standing, finalize_at, has_unsettled_invoices FROM ops_practice_deletion($1)`, practiceID,
	).Scan(&v.PracticeName, &v.ForTesting, &standing, &finalizeAt, &v.HasUnsettledInvoices)
	if errors.Is(err, sql.ErrNoRows) {
		dbtx.Rollback(tx)
		apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgPracticeNotFound, nil)
		return nil, v, false
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		dbtx.Rollback(tx)
		writeInternal(w)
		return nil, v, false
	}
	v.Pending = standing != string(practicedeletion.StandingActive)
	if finalizeAt.Valid {
		v.FinalizeAt = &finalizeAt.Time
	}
	return tx, v, true
}

func deletionCheckRead(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		practiceID, ok := practiceIDFrom(w, r)
		if !ok {
			return
		}
		tx, v, ok := beginDeletion(w, r, db, practiceID)
		if !ok {
			return
		}
		dbtx.Rollback(tx)
		apierr.WriteJSON(w, http.StatusOK, v)
	}
}

// refusal is the 409 a Practice that cannot be deleted from here earns,
// or "" when it can.
func (v deletionView) refusal() string {
	switch {
	case !v.ForTesting:
		return msgDeletionNotForTesting
	case v.Pending:
		return msgDeletionPending
	case v.HasUnsettledInvoices:
		return msgDeletionUnsettled
	}
	return ""
}

func deletionAct(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		requestKey, ok := requestKeyOf(w, r, "deletion")
		if !ok || !decodeDeclared(w, r, nil, msgDeletionOtherField, &struct{}{}) {
			return
		}
		practiceID, ok := practiceIDFrom(w, r)
		if !ok {
			return
		}
		tx, v, ok := beginDeletion(w, r, db, practiceID)
		if !ok {
			return
		}
		defer dbtx.Rollback(tx)

		op := signedIn(r)
		var prior []byte
		err := tx.QueryRowContext(r.Context(),
			`SELECT details FROM operator_acts
			  WHERE operator_id = $1 AND subject_id = $2 AND action = $3 AND details->>'requestKey' = $4`,
			op.ID, practiceID, actDeletionRequested, requestKey).Scan(&prior)
		if err == nil {
			var d deletionActDetails
			_ = json.Unmarshal(prior, &d)
			apierr.WriteJSON(w, http.StatusOK, deletionResult{PracticeName: v.PracticeName, FinalizeAt: d.FinalizeAt})
			return
		}
		if !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if msg := v.refusal(); msg != "" {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msg, nil)
			return
		}

		now := clock.Now(r.Context()).UTC()
		finalizeAt, reminderAt := practicedeletion.Schedule(now)
		actID, err := recordAct(r.Context(), tx, op, actDeletionRequested, practiceSubject(practiceID),
			deletionActDetails{RequestKey: requestKey, FinalizeAt: finalizeAt}, nil, now)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		var started bool
		if err := tx.QueryRowContext(r.Context(), `SELECT ops_start_practice_deletion($1, $2, $3, $4, $5)`,
			practiceID, actID, now, finalizeAt, reminderAt).Scan(&started); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !started {
			// coverage:ignore reason: another change committed between this request's read and its update; the function's WHERE is what refuses it
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgDeletionRaced, nil)
			return
		}
		diff, _ := json.Marshal(struct {
			FinalizeAt time.Time `json:"finalizeAt"`
		}{finalizeAt})
		if err := activity.Record(r.Context(), tx, activity.Entry{
			PracticeID:  practiceID,
			SubjectKind: activity.SubjectPractice,
			SubjectID:   practiceID,
			Action:      string(activity.ActionPracticeDeletionRequested),
			Diff:        diff,
			Actor:       activity.OperatorActor(actID),
			CreatedAt:   now,
		}); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		apierr.WriteJSON(w, http.StatusOK, deletionResult{PracticeName: v.PracticeName, FinalizeAt: finalizeAt})
	}
}
