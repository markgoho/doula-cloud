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
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/medicaidbilling"
	"doula-cloud/api/internal/npiregistry"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/pgerr"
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

// SendRequest names the payer whose drafted enrollments go to the
// clearinghouse.
type SendRequest struct {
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
	msgNotReachable   = "DoulaCloud could not reach the clearinghouse. Try again in a few minutes"
	msgNoAnswer       = "The clearinghouse did not answer in time. Try again in a few minutes. DoulaCloud checks what was sent before it sends anything again"
	msgRefused        = "The clearinghouse did not take this request. Check your Practice's Billing details, then try again in a few minutes"
	msgNotYours       = "DoulaCloud cannot enroll this NPI and EIN for your Practice. Check both in Billing details. If they are right, contact DoulaCloud support"
	msgNoSuchRow      = "That enrollment was not found"
	msgNothingToSend  = "Only a rejected or canceled enrollment the payer still needs can be sent again"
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

// StartHandler drafts the enrollments of one payer at the clearinghouse: one
// for each transaction type the payer needs an enrollment for and the Practice
// has no open one for. Nothing
// goes to the payer until SendHandler, a request of its own, so that every id
// is committed before anything is sent.
func StartHandler(client upstream) apierr.Endpoint[Overview] {
	return staffauth.HandlerOf(func(w apierr.Reply[Overview], r *http.Request, c staffauth.Call) {
		var req StartRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if payer, ok := chosenPayer(w, req.PayerID); ok {
			draft(w, r, c, client, payer, neededTypes(payer))
		}
	})
}

// SendHandler sends the payer's drafted enrollments to the clearinghouse to be
// worked. Pressing it with nothing drafted sends nothing.
func SendHandler(client upstream) apierr.Endpoint[Overview] {
	return staffauth.HandlerOf(func(w apierr.Reply[Overview], r *http.Request, c staffauth.Call) {
		var req SendRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if payer, ok := chosenPayer(w, req.PayerID); ok {
			send(w, r, c, client, payer)
		}
	})
}

func chosenPayer(w apierr.Reply[Overview], id string) (payerrates.Payer, bool) {
	payer, ok := enrollablePayer(id)
	if !ok {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgUnknownPayer, map[string]string{"payerId": msgUnknownPayer})
	}
	return payer, ok
}

// SendAgainHandler drafts a new request for the payer and transaction type of a
// rejected or canceled enrollment. The old row stays as history.
func SendAgainHandler(client upstream) apierr.Endpoint[Overview] {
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
		if !isClosed(clearinghouse.EnrollmentStatus(status)) || !known || !supportOf(payer, kind).NeedsEnrollment() {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgNothingToSend, nil)
			return
		}
		draft(w, r, c, client, payer, []string{kind})
	}, staffauth.PathID("enrollment", "enrollmentId"))
}

// ready answers why nothing may be sent for the Practice, or returns who the
// request is for, holding the lock that keeps one request at a time per
// Practice and payer: the clearinghouse takes the same enrollment twice if
// asked twice.
func ready(w apierr.Reply[Overview], r *http.Request, c staffauth.Call, payer payerrates.Payer) (requester, bool) {
	ctx := r.Context()
	if err := claimsagreement.RequireSigningConsent(ctx, c.Tx, c.PracticeID); err != nil {
		if claimsagreement.WriteRefusal(w, err, c.Reader.IsOwner()) {
			return requester{}, false
		}
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		fail(w)
		return requester{}, false
	}
	details, err := practicebilling.Read(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		fail(w)
		return requester{}, false
	}
	if missing := Missing(details); len(missing) > 0 {
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition,
			fmt.Sprintf(msgMissingDetails, joinWords(missing)), nil)
		return requester{}, false
	}
	if _, err := c.Tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, c.PracticeID+"|"+payer.ID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		fail(w)
		return requester{}, false
	}
	who, err := providerOf(ctx, c, details)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		fail(w)
		return requester{}, false
	}
	return who, true
}

// begin answers what the request has left to do, and who it is for with the
// NPI checked and the provider resolved. It has answered the caller already when ok is false,
// and calls the clearinghouse for nothing when nothing is left.
func begin[T any](w apierr.Reply[Overview], r *http.Request, c staffauth.Call, client upstream, payer payerrates.Payer, left func(context.Context) ([]T, error)) (who requester, todo []T, ok bool) {
	if who, ok = ready(w, r, c, payer); !ok {
		return who, nil, false
	}
	todo, err := left(r.Context())
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		fail(w)
		return who, nil, false
	}
	if len(todo) == 0 {
		answer(w, r, c)
		return who, nil, false
	}
	if !npiPasses(r.Context(), w, c, client.registry) {
		return who, nil, false
	}
	who.providerID, ok = provider(r.Context(), w, c, client, who.provider)
	return who, todo, ok
}

func draft(w apierr.Reply[Overview], r *http.Request, c staffauth.Call, client upstream, payer payerrates.Payer, wanted []string) {
	who, todo, ok := begin(w, r, c, client, payer, func(ctx context.Context) ([]string, error) { return unopened(ctx, c, payer.ID, wanted) })
	if !ok {
		return
	}
	ctx := r.Context()
	now := clock.Now(ctx)
	for _, kind := range todo {
		e, err := client.CreateEnrollment(ctx, who.enrollment(payer, kind))
		if err != nil {
			callFailed(w, "drafting an enrollment with "+payer.ID, err)
			return
		}
		if _, err := c.Tx.ExecContext(ctx,
			`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, enrollment_id, status, note, status_since, requested_by, requested_at)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7)`,
			c.PracticeID, payer.ID, kind, e.ID, string(e.Status), e.Note, now, c.StaffID); err != nil {
			log.Printf("payerenrollment: draft %s with %s could not be recorded, and stays an unsent draft at the clearinghouse: %v", e.ID, payer.ID, pgerr.Loggable(err))
			fail(w)
			return
		}
	}
	answer(w, r, c)
}

type drafted struct{ rowID, enrollmentID, kind string }

func send(w apierr.Reply[Overview], r *http.Request, c staffauth.Call, client upstream, payer payerrates.Payer) {
	ctx := r.Context()
	// A 500 still commits, and begin writes the provider, so the day is read first.
	day, err := practiceToday(ctx, c.Tx, c.PracticeID)
	if err != nil {
		fail(w)
		return
	}
	who, todo, ok := begin(w, r, c, client, payer, func(ctx context.Context) ([]drafted, error) { return drafts(ctx, c, payer.ID) })
	if !ok {
		return
	}
	now := clock.Now(ctx)
	var sent []string
	var callErr error
	for _, d := range todo {
		var e clearinghouse.Enrollment
		if e, callErr = submit(ctx, client, d.enrollmentID, who.enrollment(payer, d.kind)); callErr != nil {
			break
		}
		if err := keepSent(ctx, c, d, e, now, day); err != nil {
			log.Printf("payerenrollment: enrollment %s was sent and that could not be recorded: %v", d.enrollmentID, pgerr.Loggable(err))
			fail(w)
			return
		}
		sent = append(sent, d.kind)
	}
	if len(sent) > 0 {
		body, _ := json.Marshal(requestedDiff{PayerID: payer.ID, TransactionTypes: sent})
		if err := activity.Record(ctx, c.Tx, activity.Entry{
			PracticeID: c.PracticeID, SubjectKind: activity.SubjectPractice, SubjectID: c.PracticeID,
			Action: actionRequested, Diff: body, Actor: activity.StaffActor(c.StaffID), CreatedAt: now,
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
	}
	if callErr != nil {
		callFailed(w, "sending enrollments with "+payer.ID, callErr)
		return
	}
	answer(w, r, c)
}

// submit sends the draft unless the clearinghouse already has it: an earlier
// send can have landed without its answer coming back.
func submit(ctx context.Context, client clearinghouse.Client, enrollmentID string, req clearinghouse.EnrollmentRequest) (clearinghouse.Enrollment, error) {
	e, err := client.RetrieveEnrollment(ctx, enrollmentID)
	if err != nil {
		return clearinghouse.Enrollment{}, fmt.Errorf("retrieve %s: %w", enrollmentID, err)
	}
	if e.Status != clearinghouse.EnrollmentDraft {
		return e, nil
	}
	e, err = client.SubmitEnrollment(ctx, clearinghouse.EnrollmentSubmission{EnrollmentID: enrollmentID, Request: req})
	if err != nil {
		return clearinghouse.Enrollment{}, fmt.Errorf("submit %s: %w", enrollmentID, err)
	}
	return e, nil
}

func keepSent(ctx context.Context, c staffauth.Call, d drafted, e clearinghouse.Enrollment, now time.Time, day string) error {
	if _, err := c.Tx.ExecContext(ctx,
		`UPDATE payer_enrollments SET status = $2, note = $3, status_since = $4,
		        live_from = CASE WHEN $2 = 'live' THEN $5::date END
		  WHERE id = $1`,
		d.rowID, string(e.Status), e.Note, now, day); err != nil {
		return fmt.Errorf("status: %w", err)
	}
	return syncTasks(ctx, c.Tx, c.PracticeID, e, now)
}

func callFailed(w http.ResponseWriter, doing string, err error) {
	log.Printf("payerenrollment: %s: %v", doing, err)
	msg := msgNotReachable
	if chErr, ok := errors.AsType[*clearinghouse.Error](err); ok {
		//nolint:exhaustive // every other kind reads as not reachable
		switch chErr.Kind {
		case clearinghouse.Timeout:
			msg = msgNoAnswer
		case clearinghouse.Refused:
			msg = msgRefused
		}
	}
	apierr.WriteError(w, msg, http.StatusBadGateway)
}

// provider answers the clearinghouse's id for the Practice's NPI and EIN,
// registering it when the clearinghouse has none. The clearinghouse holds one
// record per NPI and EIN, both of which are typed in, so a record this
// Practice did not register is refused and nothing about it is told.
func provider(ctx context.Context, w http.ResponseWriter, c staffauth.Call, client clearinghouse.Client, p clearinghouse.Provider) (string, bool) {
	found, err := client.FindProvider(ctx, clearinghouse.ProviderQuery{NPI: p.NPI, TaxID: p.TaxID})
	if err == nil && found.ID == "" {
		found, err = client.RegisterProvider(ctx, clearinghouse.ProviderRegistration{PracticeID: c.PracticeID, Provider: p})
	}
	if err != nil {
		callFailed(w, "finding or registering the provider", err)
		return "", false
	}
	if found.PracticeID != c.PracticeID {
		log.Printf("payerenrollment: Practice %s asked to enroll under provider %s, which Practice %q registered", c.PracticeID, found.ID, found.PracticeID)
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgNotYours, nil)
		return "", false
	}
	if _, err := c.Tx.ExecContext(ctx,
		`INSERT INTO clearinghouse_providers (practice_id, provider_id) VALUES ($1, $2)
		 ON CONFLICT (practice_id) DO UPDATE SET provider_id = EXCLUDED.provider_id`,
		c.PracticeID, found.ID); err != nil {
		log.Printf("payerenrollment: keeping provider %s: %v", found.ID, pgerr.Loggable(err))
		fail(w)
		return "", false
	}
	return found.ID, true
}

// unopened lists the wanted transaction types with no open enrollment.
func unopened(ctx context.Context, c staffauth.Call, payerID string, wanted []string) ([]string, error) {
	open, err := dbtx.Strings(ctx, c.Tx,
		`SELECT transaction_type FROM payer_enrollments
		  WHERE practice_id = $1 AND payer_id = $2 AND status NOT IN ('rejected', 'canceled')`, c.PracticeID, payerID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payerenrollment: read open enrollments: %w", err)
	}
	return slices.DeleteFunc(slices.Clone(wanted), func(kind string) bool { return slices.Contains(open, kind) }), nil
}

func drafts(ctx context.Context, c staffauth.Call, payerID string) ([]drafted, error) {
	rows, err := c.Tx.QueryContext(ctx,
		`SELECT id, enrollment_id, transaction_type FROM payer_enrollments
		  WHERE practice_id = $1 AND payer_id = $2 AND status = 'draft' AND enrollment_id IS NOT NULL
		  ORDER BY requested_at, transaction_type`, c.PracticeID, payerID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payerenrollment: read drafts: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []drafted
	for rows.Next() {
		var d drafted
		if err := rows.Scan(&d.rowID, &d.enrollmentID, &d.kind); err != nil {
			// coverage:ignore reason: plain columns always scan
			return nil, fmt.Errorf("payerenrollment: scan draft: %w", err)
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("payerenrollment: iterate drafts: %w", err)
	}
	return out, nil
}

type requester struct {
	providerID     string
	provider       clearinghouse.Provider
	requesterEmail string
}

func (r requester) enrollment(payer payerrates.Payer, kind string) clearinghouse.EnrollmentRequest {
	return clearinghouse.EnrollmentRequest{
		ProviderID: r.providerID, Contact: r.provider.Contact, PayerID: clearinghousePayerID(payer, kind),
		Transactions: []string{kind}, UserEmail: r.requesterEmail,
	}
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
			// coverage:ignore reason: a slice of strings always marshals
			return fmt.Errorf("payerenrollment: marshal task fields: %w", err)
		}
		links, err := json.Marshal(t.Links)
		if err != nil {
			// coverage:ignore reason: a slice of strings always marshals
			return fmt.Errorf("payerenrollment: marshal task links: %w", err)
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
			   (practice_id, enrollment_id, task_id, responsible_party, instructions, fields, links, requested_document, complete, first_seen_at, completed_at)
			 VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, CASE WHEN $9 THEN $10::timestamptz END)
			 ON CONFLICT (practice_id, task_id) DO UPDATE SET
			   instructions = EXCLUDED.instructions, fields = EXCLUDED.fields,
			   links = EXCLUDED.links, requested_document = EXCLUDED.requested_document,
			   completed_at = CASE WHEN EXCLUDED.complete AND NOT payer_enrollment_tasks.complete THEN $10::timestamptz ELSE payer_enrollment_tasks.completed_at END,
			   complete = EXCLUDED.complete`,
			practiceID, e.ID, t.ID, t.ResponsibleParty, t.Instructions, string(fields), string(links), t.RequestedDocument, t.Complete, now); err != nil {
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
// keep them true. Owner and Admin read and start. A nil registry checks no NPI.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, client clearinghouse.Client, registry npiregistry.Registry, events *clearinghouse.Registry, store objectstore.ObjectStore) {
	events.Register(clearinghouse.KindEnrollmentChanged, SyncHandler(client))
	events.Register(clearinghouse.KindEnrollmentTask, SyncHandler(client))
	billing := medicaidbilling.Behind(ir)
	asks := upstream{Client: client, registry: registry}
	g.Get("/api/practices/{practiceId}/billing-setup/payer-enrollments", staffauth.OwnerAndAdmin, GetHandler())
	billing.ExemptGated("POST /api/practices/{practiceId}/billing-setup/payer-enrollments",
		"state-guarded: a transaction type with an open enrollment is skipped, so a repeat asks the clearinghouse for nothing",
		false, staffauth.OwnerAndAdmin, StartHandler(asks))
	billing.ExemptGated("POST /api/practices/{practiceId}/billing-setup/payer-enrollments/send",
		"state-guarded: only a draft is sent, and the clearinghouse is asked first whether it still is one, so a repeat sends nothing",
		false, staffauth.OwnerAndAdmin, SendHandler(asks))
	billing.ExemptGated("POST /api/practices/{practiceId}/billing-setup/payer-enrollments/{enrollmentId}/send-again",
		"state-guarded: only a rejected or canceled enrollment with no open request sends again, so a repeat asks for nothing",
		false, staffauth.OwnerAndAdmin, SendAgainHandler(asks))
	ir.ExemptGated("POST /api/practices/{practiceId}/billing-setup/npi-checks/{checkId}/acceptance",
		"state-guarded: a check already accepted is answered as it stands, and records nothing again",
		false, staffauth.OwnerAndAdmin, AcceptNPICheckHandler())
	g.Get("/api/practices/{practiceId}/billing-setup/enrollment-tasks", staffauth.OwnerAndAdmin, AllTasksHandler())
	g.Get("/api/practices/{practiceId}/staff/{staffId}/enrollment-tasks", staffauth.AnyStaff, MyTasksHandler())
	g.Get("/api/practices/{practiceId}/enrollment-tasks/{taskId}", staffauth.AnyStaff, TaskHandler())
	g.Get("/api/practices/{practiceId}/enrollment-tasks/{taskId}/documents/{documentId}", staffauth.AnyStaff, DocumentHandler(client))
	billing.ExemptGated("POST /api/practices/{practiceId}/enrollment-tasks/{taskId}/completion",
		"state-guarded: a task already done refuses a second answer, and a repeat before the first finished waits on the task row's lock",
		false, staffauth.AnyStaff, CompleteHandler(client, store))
	ir.ExemptGated("PUT /api/practices/{practiceId}/enrollment-tasks/{taskId}/assignee",
		"full-replace of one assignee; re-sending the same person changes and records nothing",
		false, staffauth.OwnerAndAdmin, ReassignHandler())
}
