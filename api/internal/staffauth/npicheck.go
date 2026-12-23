package staffauth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/npiregistry"
)

const (
	// MsgNPIDiffers is the summary line of a save held back because the
	// registry's entry is under another name or for an organization.
	MsgNPIDiffers = "The NPI Registry's entry for this NPI differs from yours"
	// MsgNoNPICheck is what a read answers while nothing holds a save back.
	MsgNoNPICheck = "No NPI check is waiting"
)

// OwnNPICheck is the registry's answer that holds a person's own NPI back,
// beside their own name.
type OwnNPICheck struct {
	ID           string             `json:"id"`
	NPI          string             `json:"npi"`
	Name         string             `json:"name"`
	Status       npiregistry.Status `json:"status"`
	NameDiffers  bool               `json:"nameDiffers"`
	KindDiffers  bool               `json:"kindDiffers"`
	RegistryName string             `json:"registryName"`
	RegistryKind npiregistry.Kind   `json:"registryKind"`
}

type ownNPICheck struct {
	npiregistry.Answer
	id         string
	npi        string
	name       string
	checkedAt  time.Time
	acceptedAt sql.NullTime
}

// holds is whether the NPI may not be kept yet. A registry that gave no answer
// holds nothing back.
func (k ownNPICheck) holds() bool { return k.IsRefused() || k.waits() }

func (k ownNPICheck) waits() bool { return k.Differs() && !k.acceptedAt.Valid }

// settles is whether k answers for the NPI without asking the registry again.
// One the person already has on file is asked about once.
func (k ownNPICheck) settles(isOnFile bool, now time.Time) bool {
	return k.Status == npiregistry.Active && (now.Sub(k.checkedAt) < npiregistry.AnswerLasts || (isOnFile && !k.waits()))
}

// latestOwnNPICheck is the last check of any NPI, or of npi under name where
// npi is given. Its id is empty when there is none.
func latestOwnNPICheck(ctx context.Context, tx *sql.Tx, staffID, npi, name string) (ownNPICheck, error) {
	var k ownNPICheck
	err := tx.QueryRowContext(ctx,
		`SELECT id, npi, staff_name, status, registry_name, registry_kind, name_differs, kind_differs, checked_at, accepted_at
		   FROM staff_npi_checks
		  WHERE staff_id = $1 AND ($2 = '' OR (npi = $2 AND staff_name = $3))
		  ORDER BY checked_at DESC LIMIT 1`, staffID, npi, name).
		Scan(&k.id, &k.npi, &k.name, &k.Status, &k.Name, &k.Kind, &k.NameDiffers, &k.KindDiffers, &k.checkedAt, &k.acceptedAt)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return ownNPICheck{}, fmt.Errorf("staffauth: read own npi check: %w", err)
	}
	return k, nil
}

// checkOwnNPI asks the registry about the NPI a person is saving as their own.
// goOnID is the check they read and went on from: one that is no longer the
// latest for this NPI and name is not an acceptance, so the registry is asked
// again.
func checkOwnNPI(ctx context.Context, tx *sql.Tx, registry npiregistry.Registry, self selfStaff, npi, goOnID string) (ownNPICheck, error) {
	last, err := latestOwnNPICheck(ctx, tx, self.ID, npi, self.Name)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return ownNPICheck{}, err
	}
	now := clock.Now(ctx)
	if last.id != "" && last.id == goOnID && last.waits() {
		last.acceptedAt = sql.NullTime{Time: now, Valid: true}
		if _, err := tx.ExecContext(ctx, `UPDATE staff_npi_checks SET accepted_at = $2 WHERE id = $1`, last.id, now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return ownNPICheck{}, fmt.Errorf("staffauth: accept own npi check: %w", err)
		}
		return last, nil
	}
	if last.settles(npi == self.NPI, now) {
		return last, nil
	}
	k := ownNPICheck{Answer: npiregistry.Ask(ctx, registry, npi, npiregistry.Individual, self.Name), checkedAt: now}
	if last.IsSameEntry(k.Answer) {
		k.acceptedAt = last.acceptedAt
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO staff_npi_checks
		   (staff_id, npi, staff_name, status, registry_name, registry_kind, name_differs, kind_differs, checked_at, accepted_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		self.ID, npi, self.Name, string(k.Status), k.Name, string(k.Kind), k.NameDiffers, k.KindDiffers, k.checkedAt, k.acceptedAt); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return ownNPICheck{}, fmt.Errorf("staffauth: keep own npi check: %w", err)
	}
	return k, nil
}

func refuseNPI(w http.ResponseWriter, k ownNPICheck) {
	if k.waits() {
		apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgNPIDiffers, nil)
		return
	}
	message := MsgNPINotListed
	if k.Status == npiregistry.Deactivated {
		message = MsgNPIDeactivated
	}
	apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgSaveRefused, map[string]string{fieldNPI: message})
}

// OwnNPICheckHandler reads the check that held the caller's last save back
// with a way to go on.
func OwnNPICheckHandler(db *sql.DB) apierr.Endpoint[OwnNPICheck] {
	return apierr.Bind[OwnNPICheck](authn.Handler(db, authn.TierStaff, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, uid string) {
		self, ok := requireSelf(w, r, tx, uid)
		if !ok {
			return
		}
		k, err := latestOwnNPICheck(r.Context(), tx, self.ID, "", "")
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !k.waits() {
			apierr.WriteError(w, MsgNoNPICheck, http.StatusNotFound)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, OwnNPICheck{
			ID: k.id, NPI: k.npi, Name: k.name, Status: k.Status, NameDiffers: k.NameDiffers, KindDiffers: k.KindDiffers,
			RegistryName: k.Name, RegistryKind: k.Kind,
		})
	}))
}

// redactOwnNPIChecks takes the number and both names off every check, and
// keeps what was answered, when, and whether the person went on (ADR-0033).
func redactOwnNPIChecks(ctx context.Context, tx *sql.Tx, staffID string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE staff_npi_checks SET npi = NULL, staff_name = NULL, registry_name = NULL WHERE staff_id = $1`, staffID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: redact own npi checks: %w", err)
	}
	return nil
}
