package payerenrollment

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log"
	"net/http"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claimsagreement"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicebilling"
	"doula-cloud/api/internal/staffauth"
)

const (
	actionRequested     = string(activity.ActionPayerEnrollmentRequested)
	actionStatusChanged = string(activity.ActionPayerEnrollmentStatusChanged)
)

// StartRequest names the payer to enroll with.
type StartRequest struct {
	PayerID string `json:"payerId"`
}

type requestedDiff struct {
	PayerID          string   `json:"payerId"`
	TransactionTypes []string `json:"transactionTypes"`
}

type statusDiff struct {
	PayerID          string   `json:"payerId"`
	TransactionTypes []string `json:"transactionTypes"`
	From             string   `json:"from"`
	To               string   `json:"to"`
}

const (
	msgUnknownPayer   = "Choose a payer from the list"
	msgNotReachable   = "DoulaCloud could not reach the clearinghouse. Nothing was sent for the rest of this request. Try again in a few minutes"
	msgMaybeCreated   = "The clearinghouse did not answer in time, so this request may or may not have been filed. Wait for Billing setup to show it before sending it again"
	msgNoSuchRow      = "That enrollment was not found"
	msgNothingToSend  = "Only a rejected or canceled enrollment can be sent again"
	msgMissingDetails = "Add your Practice's %s in Billing details before you start an enrollment"
)

// GetHandler answers the Payer enrollments section. Owner and Admin, declared
// at the mount.
func GetHandler() apierr.Endpoint[Overview] {
	return staffauth.HandlerOf(func(w apierr.Reply[Overview], r *http.Request, c staffauth.Call) {
		answer(w, r, c)
	})
}

// jscpd:ignore-start -- the Practice-scoped read answer's shape, as each settings package writes it
func answer(w apierr.Reply[Overview], r *http.Request, c staffauth.Call) {
	out, err := Read(r.Context(), c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(http.StatusOK, out)
}

// jscpd:ignore-end

// StartHandler starts the enrollments of one payer: one request to the
// clearinghouse for each transaction type the Practice has no open enrollment
// for. Pressing it when every type has one asks for nothing.
func StartHandler(client clearinghouse.Client) apierr.Endpoint[Overview] {
	return staffauth.HandlerOf(func(w apierr.Reply[Overview], r *http.Request, c staffauth.Call) {
		var req StartRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		payer, ok := enrollablePayer(req.PayerID)
		if !ok {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgUnknownPayer, map[string]string{"payerId": msgUnknownPayer})
			return
		}
		request(w, r, c, client, payer, TransactionTypes)
	})
}

// SendAgainHandler is a new request for the payer and transaction type of a
// rejected or canceled enrollment. The old row stays as history.
func SendAgainHandler(client clearinghouse.Client) apierr.Endpoint[Overview] {
	return staffauth.HandlerOf(func(w apierr.Reply[Overview], r *http.Request, c staffauth.Call) {
		var payerID, kind, status string
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT payer_id, transaction_type, status FROM payer_enrollments WHERE id = $1`, c.ID("enrollmentId")).
			Scan(&payerID, &kind, &status)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, msgNoSuchRow, http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		payer, known := enrollablePayer(payerID)
		if !isClosed(clearinghouse.EnrollmentStatus(status)) || !known {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgNothingToSend, nil)
			return
		}
		request(w, r, c, client, payer, []string{kind})
	}, staffauth.PathID("enrollment", "enrollmentId"))
}

func request(w apierr.Reply[Overview], r *http.Request, c staffauth.Call, client clearinghouse.Client, payer payerrates.Payer, wanted []string) {
	ctx := r.Context()
	if err := claimsagreement.RequireSigningConsent(ctx, c.Tx, c.PracticeID); err != nil {
		if claimsagreement.WriteRefusal(w, err, c.Reader.IsOwner()) {
			return
		}
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	details, err := practicebilling.Read(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	if missing := Missing(details); len(missing) > 0 {
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition,
			fmt.Sprintf(msgMissingDetails, joinWords(missing)), nil)
		return
	}

	// One request at a time per Practice and payer: the clearinghouse takes
	// the same enrollment twice if asked twice.
	if _, err := c.Tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, c.PracticeID+"|"+payer.ID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	now := clock.Now(ctx)
	todo, err := reserve(ctx, c, payer.ID, wanted, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	if len(todo) == 0 {
		answer(w, r, c)
		return
	}

	providerID, err := providerFor(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	provider, err := providerOf(ctx, c, details)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	var created []string
	var callErr error
	var keepErr error
	for _, t := range todo {
		e, err := client.CreateEnrollment(ctx, clearinghouse.EnrollmentRequest{
			Provider:           provider.provider,
			ProviderID:         providerID,
			PayerID:            clearinghousePayerID(payer, t.kind),
			Transactions:       []string{t.kind},
			RequestedEffective: clearinghouse.Date(today(ctx)),
			UserEmail:          provider.requesterEmail,
		})
		if err != nil {
			callErr = err
			break
		}
		// The id the clearinghouse answered with is written first and on its
		// own: it cannot be asked for again, so it is the one write that must
		// not be lost to a failure in any later one.
		if _, err := c.Tx.ExecContext(ctx,
			`UPDATE payer_enrollments SET enrollment_id = $2, status = $3, note = $4, status_since = $5 WHERE id = $1`,
			t.id, e.ID, string(e.Status), e.Note, now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			log.Printf("payerenrollment: the clearinghouse took enrollment %s for %s and it could not be recorded: %v", e.ID, payer.ID, err)
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		created = append(created, t.kind)
		if keepErr = keepRest(ctx, c, e, &providerID, now); keepErr != nil {
			log.Printf("payerenrollment: keeping the rest of enrollment %s: %v", e.ID, keepErr)
			break
		}
	}

	// Rows with no enrollment id never reached the clearinghouse: clear them
	// so the next press asks again.
	if _, err := c.Tx.ExecContext(ctx,
		`DELETE FROM payer_enrollments WHERE practice_id = $1 AND payer_id = $2 AND enrollment_id IS NULL`,
		c.PracticeID, payer.ID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		log.Printf("payerenrollment: clearing unsent rows: %v", err)
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	if len(created) > 0 {
		body, _ := json.Marshal(requestedDiff{PayerID: payer.ID, TransactionTypes: created})
		if err := activity.Record(ctx, c.Tx, activity.Entry{
			PracticeID: c.PracticeID, SubjectKind: activity.SubjectPractice, SubjectID: c.PracticeID,
			Action: actionRequested, Diff: body, Actor: activity.StaffActor(c.StaffID), CreatedAt: now,
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
	}
	if keepErr != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	if callErr != nil {
		log.Printf("payerenrollment: creating enrollment with %s: %v", payer.ID, callErr)
		msg := msgNotReachable
		var chErr *clearinghouse.Error
		if errors.As(callErr, &chErr) && chErr.Kind == clearinghouse.Timeout {
			msg = msgMaybeCreated
		}
		apierr.WriteError(w, msg, http.StatusBadGateway)
		return
	}
	answer(w, r, c)
}

// keepRest writes what follows the enrollment id: the provider id and the
// tasks. They run under a savepoint, so one that fails is undone alone and the
// id already written stays with the request, which answers 500. The tasks come
// back by webhook, and the next press finds the enrollment open.
func keepRest(ctx context.Context, c staffauth.Call, e clearinghouse.Enrollment, providerID *string, now time.Time) error {
	if _, err := c.Tx.ExecContext(ctx, `SAVEPOINT keep_rest`); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("savepoint: %w", err)
	}
	keep := func() error {
		if *providerID == "" && e.ProviderID != "" {
			if _, err := c.Tx.ExecContext(ctx,
				`INSERT INTO clearinghouse_providers (practice_id, provider_id) VALUES ($1, $2)
				 ON CONFLICT (practice_id) DO UPDATE SET provider_id = EXCLUDED.provider_id`,
				c.PracticeID, e.ProviderID); err != nil {
				return fmt.Errorf("provider id: %w", err)
			}
			*providerID = e.ProviderID
		}
		return syncTasks(ctx, c.Tx, c.PracticeID, e, now)
	}
	if err := keep(); err != nil {
		if _, rollbackErr := c.Tx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT keep_rest`); rollbackErr != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return errors.Join(err, rollbackErr)
		}
		return err
	}
	if _, err := c.Tx.ExecContext(ctx, `RELEASE SAVEPOINT keep_rest`); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("release savepoint: %w", err)
	}
	return nil
}

type reservation struct{ id, kind string }

// reserve writes a row for each wanted transaction type that has no open one,
// before any call is made.
func reserve(ctx context.Context, c staffauth.Call, payerID string, wanted []string, now time.Time) ([]reservation, error) {
	var out []reservation
	for _, kind := range TransactionTypes {
		if !slices.Contains(wanted, kind) {
			continue
		}
		var id string
		err := c.Tx.QueryRowContext(ctx,
			`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_by, requested_at)
			 VALUES ($1, $2, $3, 'draft', $4, $5, $4)
			 ON CONFLICT (practice_id, payer_id, transaction_type) WHERE status NOT IN ('rejected', 'canceled') DO NOTHING
			 RETURNING id`,
			c.PracticeID, payerID, kind, now, c.StaffID).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, fmt.Errorf("payerenrollment: reserve %s: %w", kind, err)
		}
		out = append(out, reservation{id: id, kind: kind})
	}
	return out, nil
}

func providerFor(ctx context.Context, tx *sql.Tx, practiceID string) (string, error) {
	var id string
	err := tx.QueryRowContext(ctx, `SELECT provider_id FROM clearinghouse_providers WHERE practice_id = $1`, practiceID).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("payerenrollment: read provider id: %w", err)
	}
	return id, nil
}

type requester struct {
	provider       clearinghouse.Provider
	requesterEmail string
}

func providerOf(ctx context.Context, c staffauth.Call, d practicebilling.Details) (requester, error) {
	var name, email string
	if err := c.Tx.QueryRowContext(ctx, `SELECT name, email FROM staff WHERE id = $1`, c.StaffID).Scan(&name, &email); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return requester{}, fmt.Errorf("payerenrollment: read requester: %w", err)
	}
	first, last, _ := strings.Cut(strings.TrimSpace(name), " ")
	if last == "" {
		last = first
	}
	address := clearinghouse.Address{
		Line1: d.AddressLine1, Line2: d.AddressLine2, City: d.AddressLocality, State: d.AddressRegion, PostalCode: d.AddressPostalCode,
	}
	return requester{
		provider: clearinghouse.Provider{
			Name: d.BillingName, NPI: d.NPI, TaxID: d.EIN,
			Contact: clearinghouse.Contact{FirstName: first, LastName: last, Email: email, Phone: d.Phone, Address: address},
		},
		requesterEmail: email,
	}, nil
}

func joinWords(items []string) string {
	if len(items) == 1 {
		return items[0]
	}
	return strings.Join(items[:len(items)-1], ", ") + " and " + items[len(items)-1]
}

// SyncHandler is the webhook half that keeps enrollments true. Events are
// thin, so it fetches the enrollment through the port first, with no
// transaction open, and returns the step that applies it. An event for an
// enrollment this database does not hold changes nothing. Register it for
// every kind that names an enrollment.
func SyncHandler(client clearinghouse.Client) clearinghouse.Handler {
	return func(ctx context.Context, ev clearinghouse.Event) (clearinghouse.Apply, error) {
		e, err := client.RetrieveEnrollment(ctx, ev.EnrollmentID)
		if err != nil {
			return nil, fmt.Errorf("payerenrollment: retrieve enrollment %s: %w", ev.EnrollmentID, err)
		}
		return func(ctx context.Context, tx *sql.Tx) error { return apply(ctx, tx, e) }, nil
	}
}

func apply(ctx context.Context, tx *sql.Tx, e clearinghouse.Enrollment) error {
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.clearinghouse_webhook_trusted', 'true', true)`); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: open the webhook door: %w", err)
	}
	var practiceID string
	err := tx.QueryRowContext(ctx, `SELECT practice_id FROM payer_enrollments WHERE enrollment_id = $1 LIMIT 1`, e.ID).Scan(&practiceID)
	if _, closeErr := tx.ExecContext(ctx, `SELECT set_config('app.clearinghouse_webhook_trusted', 'false', true)`); closeErr != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: close the webhook door: %w", closeErr)
	}
	if errors.Is(err, sql.ErrNoRows) {
		log.Printf("payerenrollment: event for enrollment %s, which no Practice holds", e.ID)
		return nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: find practice of %s: %w", e.ID, err)
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: scope to practice: %w", err)
	}
	now := clock.Now(ctx)
	if err := syncTasks(ctx, tx, practiceID, e, now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}

	var id, payerID, kind, from string
	if err := tx.QueryRowContext(ctx,
		`SELECT id, payer_id, transaction_type, status FROM payer_enrollments WHERE enrollment_id = $1 AND practice_id = $2`,
		e.ID, practiceID).Scan(&id, &payerID, &kind, &from); err != nil {
		// coverage:ignore reason: the row was just read by the trusted door, so it is there
		return fmt.Errorf("payerenrollment: read enrollment %s: %w", e.ID, err)
	}
	to := string(e.Status)
	if from == to {
		if _, err := tx.ExecContext(ctx, `UPDATE payer_enrollments SET note = $2 WHERE id = $1`, id, e.Note); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("payerenrollment: update note: %w", err)
		}
		return nil
	}
	day, err := practiceToday(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE payer_enrollments SET status = $2, note = $3, status_since = $4,
		        live_from = CASE WHEN $2 = 'live' THEN $5::date ELSE live_from END,
		        ended_on = CASE WHEN $2 = 'live' THEN NULL WHEN $6 = 'live' THEN $5::date ELSE ended_on END
		  WHERE id = $1`,
		id, to, e.Note, now, day, from); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: update status: %w", err)
	}
	body, _ := json.Marshal(statusDiff{PayerID: payerID, TransactionTypes: []string{kind}, From: from, To: to})
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID: practiceID, SubjectKind: activity.SubjectPractice, SubjectID: practiceID,
		Action: actionStatusChanged, Diff: body, Actor: activity.SystemActor(), CreatedAt: now,
	}, activity.ScopedTo(practiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: record status change: %w", err)
	}
	return nil
}

// syncTasks keeps the tasks the clearinghouse reports on an enrollment, for
// the screen that works them (#3470). Nothing here acts on one.
func syncTasks(ctx context.Context, tx *sql.Tx, practiceID string, e clearinghouse.Enrollment, now time.Time) error {
	for _, t := range e.Tasks {
		fields, err := json.Marshal(t.Fields)
		if err != nil {
			// coverage:ignore reason: a slice of two strings always marshals
			return fmt.Errorf("payerenrollment: marshal task fields: %w", err)
		}
		var wasComplete bool
		known := true
		if err := tx.QueryRowContext(ctx,
			`SELECT complete FROM payer_enrollment_tasks WHERE practice_id = $1 AND task_id = $2`, practiceID, t.ID).Scan(&wasComplete); errors.Is(err, sql.ErrNoRows) {
			known = false
		} else if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("payerenrollment: read task %s: %w", t.ID, err)
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO payer_enrollment_tasks
			   (practice_id, enrollment_id, task_id, responsible_party, instructions, fields, form_download_url, requested_document, complete, first_seen_at, completed_at)
			 VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, CASE WHEN $9 THEN $10::timestamptz END)
			 ON CONFLICT (practice_id, task_id) DO UPDATE SET
			   instructions = EXCLUDED.instructions, fields = EXCLUDED.fields,
			   form_download_url = EXCLUDED.form_download_url, requested_document = EXCLUDED.requested_document,
			   completed_at = CASE WHEN EXCLUDED.complete AND NOT payer_enrollment_tasks.complete THEN $10::timestamptz ELSE payer_enrollment_tasks.completed_at END,
			   complete = EXCLUDED.complete`,
			practiceID, e.ID, t.ID, t.ResponsibleParty, t.Instructions, string(fields), t.FormDownloadURL, t.RequestedDocument, t.Complete, now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("payerenrollment: keep task %s: %w", t.ID, err)
		}
		if err := noteTask(ctx, tx, practiceID, e, t, known, wasComplete, now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	return nil
}

// Mount registers the Payer enrollments routes and the webhook handlers that
// keep them true. Owner and Admin read and start.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, client clearinghouse.Client, events *clearinghouse.Registry, store objectstore.ObjectStore) {
	events.Register(clearinghouse.KindEnrollmentChanged, SyncHandler(client))
	events.Register(clearinghouse.KindEnrollmentTask, SyncHandler(client))
	g.Get("/api/practices/{practiceId}/billing-setup/payer-enrollments", staffauth.OwnerAndAdmin, GetHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/billing-setup/payer-enrollments",
		"state-guarded: a transaction type with an open enrollment is skipped, so a repeat asks the clearinghouse for nothing",
		false, staffauth.OwnerAndAdmin, StartHandler(client))
	ir.ExemptGated("POST /api/practices/{practiceId}/billing-setup/payer-enrollments/{enrollmentId}/send-again",
		"state-guarded: only a rejected or canceled enrollment with no open request sends again, so a repeat asks for nothing",
		false, staffauth.OwnerAndAdmin, SendAgainHandler(client))
	g.Get("/api/practices/{practiceId}/billing-setup/enrollment-tasks", staffauth.OwnerAndAdmin, AllTasksHandler())
	g.Get("/api/practices/{practiceId}/staff/{staffId}/enrollment-tasks", staffauth.AnyStaff, MyTasksHandler())
	g.Get("/api/practices/{practiceId}/enrollment-tasks/{taskId}", staffauth.AnyStaff, TaskHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/enrollment-tasks/{taskId}/document",
		"state-guarded: a task already done refuses a second file, and a repeat before the first finished waits on the task row's lock",
		false, staffauth.AnyStaff, UploadHandler(client, store))
	ir.ExemptGated("PUT /api/practices/{practiceId}/enrollment-tasks/{taskId}/assignee",
		"full-replace of one assignee; re-sending the same person changes and records nothing",
		false, staffauth.OwnerAndAdmin, ReassignHandler())
}
