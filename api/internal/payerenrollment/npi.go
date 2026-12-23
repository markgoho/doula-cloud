package payerenrollment

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/npiregistry"
	"doula-cloud/api/internal/practicebilling"
	"doula-cloud/api/internal/programenrollment"
	"doula-cloud/api/internal/staffauth"
)

// upstream is who an enrollment asks: the clearinghouse, and the public NPI
// registry before it.
type upstream struct {
	clearinghouse.Client
	registry npiregistry.Registry
}

// NPIStatus is the NPI registry's answer about the Practice's NPI.
type NPIStatus string

// The four answers. NPIUnavailable is a registry that gave none.
const (
	NPIActive      NPIStatus = "active"
	NPIDeactivated NPIStatus = "deactivated"
	NPINotListed   NPIStatus = "not_listed"
	NPIUnavailable NPIStatus = "unavailable"
)

// NPICheck is one answer that holds an enrollment back, beside what is on file.
type NPICheck struct {
	ID          string    `json:"id"`
	NPI         string    `json:"npi"`
	BillingName string    `json:"billingName"`
	Status      NPIStatus `json:"status"`
	NameDiffers bool      `json:"nameDiffers"`
	KindDiffers bool      `json:"kindDiffers"`
	// RegistryName and RegistryKind are empty unless Status is active.
	RegistryName string           `json:"registryName"`
	RegistryKind npiregistry.Kind `json:"registryKind,omitempty"`
	// DoulaName is the member whose own NPI this also is; empty for a group's.
	DoulaName string `json:"doulaName"`
	// CheckedAt is when the registry was asked (RFC 3339).
	CheckedAt string `json:"checkedAt"`
	// CanGoOn is whether an Owner or Admin may enroll with this NPI anyway.
	CanGoOn bool `json:"canGoOn"`
}

// npiCheckLasts is how long one answer covers the requests after it: Start and
// Send are two requests, and a Practice enrolls with several payers in a day.
const npiCheckLasts = 24 * time.Hour

const (
	msgNPINotListed   = "The NPI Registry does not list this NPI. Check it in Billing details"
	msgNPIDeactivated = "The NPI Registry lists this NPI as deactivated. Check it in Billing details"
	msgNPIDiffers     = "The NPI Registry's entry for this NPI differs from your Practice's"
	msgNPINotChecked  = "DoulaCloud could not reach the NPI Registry to check this NPI"
	msgNoSuchCheck    = "That NPI check was not found"
	msgCheckReplaced  = "The NPI or Billing details changed since this check. Start the enrollment again"
)

type onFile struct {
	npi, billingName string
	kind             npiregistry.Kind
	doulaName        string
}

type npiCheck struct {
	id           string
	status       NPIStatus
	registryName string
	registryKind npiregistry.Kind
	nameDiffers  bool
	kindDiffers  bool
	checkedAt    time.Time
	acceptedBy   sql.NullString
	acceptedAt   sql.NullTime
}

func (k npiCheck) holds() bool {
	return !k.acceptedAt.Valid && (k.status != NPIActive || k.nameDiffers || k.kindDiffers)
}

func (k npiCheck) canGoOn() bool { return k.status == NPIActive || k.status == NPIUnavailable }

func (k npiCheck) isAnsweredAs(other npiCheck) bool {
	return k.status == NPIActive && other.status == NPIActive &&
		k.registryName == other.registryName && k.registryKind == other.registryKind
}

func (k npiCheck) refusal() string {
	//nolint:exhaustive // an active NPI that holds an enrollment back differs
	switch k.status {
	case NPINotListed:
		return msgNPINotListed
	case NPIDeactivated:
		return msgNPIDeactivated
	case NPIUnavailable:
		return msgNPINotChecked
	}
	return msgNPIDiffers
}

func readOnFile(ctx context.Context, tx *sql.Tx, practiceID string) (onFile, error) {
	d, err := practicebilling.Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return onFile{}, fmt.Errorf("payerenrollment: read billing details: %w", err)
	}
	biller, err := programenrollment.ReadBiller(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return onFile{}, fmt.Errorf("payerenrollment: read biller: %w", err)
	}
	out := onFile{npi: d.NPI, billingName: d.BillingName, doulaName: biller.Name}
	//nolint:exhaustive // an unknown biller has no kind to expect
	switch biller.BillsAs {
	case programenrollment.BillsAsIndividual:
		out.kind = npiregistry.Individual
	case programenrollment.BillsAsGroup:
		out.kind = npiregistry.Organization
	}
	return out, nil
}

func latestCheck(ctx context.Context, tx *sql.Tx, practiceID string) (onFile, npiCheck, error) {
	f, err := readOnFile(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, npiCheck{}, err
	}
	var k npiCheck
	err = tx.QueryRowContext(ctx,
		`SELECT id, status, registry_name, registry_kind, name_differs, kind_differs, checked_at, accepted_by, accepted_at
		   FROM npi_registry_checks
		  WHERE practice_id = $1 AND npi = $2 AND billing_name = $3 AND expected_kind = $4
		  ORDER BY checked_at DESC LIMIT 1`, practiceID, f.npi, f.billingName, string(f.kind)).
		Scan(&k.id, &k.status, &k.registryName, &k.registryKind, &k.nameDiffers, &k.kindDiffers, &k.checkedAt, &k.acceptedBy, &k.acceptedAt)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, npiCheck{}, fmt.Errorf("payerenrollment: read npi check: %w", err)
	}
	return f, k, nil
}

func holdingCheck(ctx context.Context, tx *sql.Tx, practiceID string) (*NPICheck, error) {
	f, k, err := latestCheck(ctx, tx, practiceID)
	if err != nil || k.id == "" || !k.holds() {
		return nil, err
	}
	return &NPICheck{
		ID: k.id, NPI: f.npi, BillingName: f.billingName, Status: k.status, NameDiffers: k.nameDiffers, KindDiffers: k.kindDiffers,
		RegistryName: k.registryName, RegistryKind: k.registryKind, DoulaName: f.doulaName,
		CheckedAt: k.checkedAt.UTC().Format(time.RFC3339), CanGoOn: k.canGoOn(),
	}, nil
}

// A refusal here still commits, so its check is kept.
func npiPasses(ctx context.Context, w http.ResponseWriter, c staffauth.Call, registry npiregistry.Registry) bool {
	if registry == nil {
		return true
	}
	k, err := checkNPI(ctx, c, registry)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		fail(w)
		return false
	}
	if k.holds() {
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, k.refusal(), nil)
		return false
	}
	return true
}

func checkNPI(ctx context.Context, c staffauth.Call, registry npiregistry.Registry) (npiCheck, error) {
	f, last, err := latestCheck(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return npiCheck{}, err
	}
	now := clock.Now(ctx)
	if last.id != "" && !last.holds() && now.Sub(last.checkedAt) < npiCheckLasts {
		return last, nil
	}
	k := npiCheck{status: NPIUnavailable, checkedAt: now}
	entry, err := registry.Lookup(ctx, f.npi)
	if err != nil {
		log.Printf("payerenrollment: NPI registry: %v", err)
	} else {
		k.status = NPIStatus(entry.Status)
		k.registryName, k.registryKind = entry.Name, entry.Kind
		k.nameDiffers = k.status == NPIActive && !entry.IsNamed(f.billingName) && !entry.IsNamed(f.doulaName)
		k.kindDiffers = k.status == NPIActive && f.kind != "" && entry.Kind != f.kind
	}
	if last.acceptedAt.Valid && last.isAnsweredAs(k) {
		k.acceptedBy, k.acceptedAt = last.acceptedBy, last.acceptedAt
	}
	return k, keepCheck(ctx, c, f, k)
}

func keepCheck(ctx context.Context, c staffauth.Call, f onFile, k npiCheck) error {
	if _, err := c.Tx.ExecContext(ctx,
		`INSERT INTO npi_registry_checks
		   (practice_id, npi, billing_name, expected_kind, status, registry_name, registry_kind, name_differs, kind_differs, checked_by, checked_at, accepted_by, accepted_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
		c.PracticeID, f.npi, f.billingName, string(f.kind), string(k.status), k.registryName, string(k.registryKind),
		k.nameDiffers, k.kindDiffers, c.StaffID, k.checkedAt, k.acceptedBy, k.acceptedAt); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: keep npi check: %w", err)
	}
	return recordNPI(ctx, c, activity.ActionNPIChecked, k, k.checkedAt)
}

type npiDiff struct {
	Status      NPIStatus `json:"status"`
	NameDiffers bool      `json:"nameDiffers"`
	KindDiffers bool      `json:"kindDiffers"`
}

func recordNPI(ctx context.Context, c staffauth.Call, action activity.PracticeAction, k npiCheck, at time.Time) error {
	body, _ := json.Marshal(npiDiff{Status: k.status, NameDiffers: k.nameDiffers, KindDiffers: k.kindDiffers})
	if err := activity.Record(ctx, c.Tx, activity.Entry{
		PracticeID: c.PracticeID, SubjectKind: activity.SubjectPractice, SubjectID: c.PracticeID,
		Action: string(action), Diff: body, Actor: activity.StaffActor(c.StaffID), CreatedAt: at,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: record %s: %w", action, err)
	}
	return nil
}

// AcceptNPICheckHandler goes on with an NPI the registry's answer differs from,
// or gave no answer about, and records who did. It takes the check the person
// read, so an answer about details that have changed since is refused. An NPI
// that is not listed or is deactivated has no way on.
func AcceptNPICheckHandler() apierr.Endpoint[Overview] {
	return staffauth.HandlerOf(func(w apierr.Reply[Overview], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		var id string
		err := c.Tx.QueryRowContext(ctx,
			`SELECT id FROM npi_registry_checks WHERE id = $1 AND practice_id = $2 FOR UPDATE`, c.ID("checkId"), c.PracticeID).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, msgNoSuchCheck, http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		_, k, err := latestCheck(ctx, c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		switch {
		case k.id != id:
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgCheckReplaced, nil)
			return
		case !k.canGoOn():
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, k.refusal(), nil)
			return
		case k.holds():
			if err := accept(ctx, c, k); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				fail(w)
				return
			}
		}
		answer(w, r, c)
	}, staffauth.PathID("NPI check", "checkId"))
}

func accept(ctx context.Context, c staffauth.Call, k npiCheck) error {
	now := clock.Now(ctx)
	if _, err := c.Tx.ExecContext(ctx,
		`UPDATE npi_registry_checks SET accepted_by = $2, accepted_at = $3 WHERE id = $1`, k.id, c.StaffID, now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: accept npi check: %w", err)
	}
	return recordNPI(ctx, c, activity.ActionNPICheckAccepted, k, now)
}
