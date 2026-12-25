package staffauth

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/npi"
	"doula-cloud/api/internal/npiregistry"
)

const (
	fieldNPI           = "npi"
	fieldCertification = "certification"

	// MaxCertificationLength is the most characters a certification may
	// hold: room for several credentials and their bodies, short enough to
	// print on a Superbill line.
	MaxCertificationLength = 200
)

// UpdateCredentialsRequest is the whole body of a save: both fields are
// optional, and an empty one clears what was stored.
type UpdateCredentialsRequest struct {
	NPI           string `json:"npi"`
	Certification string `json:"certification"`
	// GoOnWithNPICheckID is the check the person read and went on from, where
	// the registry's entry differs from them.
	GoOnWithNPICheckID string `json:"goOnWithNpiCheckId,omitempty"`
}

// CredentialsResponse is what a save returns: the stored values, empty
// where nothing is stored.
type CredentialsResponse struct {
	NPI           string `json:"npi"`
	Certification string `json:"certification"`
	// NPIStatus is the NPI registry's answer about the NPI. Absent where no NPI
	// is stored, or where this deployment asks no registry.
	NPIStatus npiregistry.Status `json:"npiStatus,omitempty"`
}

// normalizeNPI drops the spaces and hyphens a person types between digit
// groups. The check itself is npi.Valid.
func normalizeNPI(raw string) string {
	return strings.NewReplacer(" ", "", "-", "").Replace(strings.TrimSpace(raw))
}

// credentialDetails reports, per field, what is wrong with a save. It is
// nil when both fields are acceptable.
func credentialDetails(number, certification string) map[string]string {
	details := map[string]string{}
	switch {
	case number == "":
	case len(number) != 10 || strings.Trim(number, "0123456789") != "":
		details[fieldNPI] = MsgNPIWrongShape
	case !npi.Valid(number):
		details[fieldNPI] = MsgNPIFailsCheck
	}
	if utf8.RuneCountInString(certification) > MaxCertificationLength {
		details[fieldCertification] = MsgCertificationTooLong
	}
	if len(details) == 0 {
		return nil
	}
	return details
}

// UpdateCredentialsHandler lets a Staff member enter their own NPI and
// certification (#3389). Like the name and the work state they are facts
// about the person, so the route sits outside any Practice, carries no
// staff id, and writes only the row the session resolves to.
//
// A change is recorded as one Activity entry on each of the person's
// Memberships, since Activity is scoped to a Practice, in the same
// transaction as the change. Saving what is already stored records
// nothing.
//
// An NPI is checked in the public NPI registry first (#4297). One it does not
// list, or lists as deactivated, is not kept. One listed under another name or
// for an organization is held back until the person goes on with it. A refusal
// here still commits, so its check is kept.
func UpdateCredentialsHandler(db *sql.DB, registry npiregistry.Registry) apierr.Endpoint[CredentialsResponse] {
	return apierr.Bind[CredentialsResponse](authn.Handler(db, authn.TierStaff, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, uid string) {
		var req UpdateCredentialsRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		number, certification := normalizeNPI(req.NPI), strings.TrimSpace(req.Certification)
		if details := credentialDetails(number, certification); details != nil {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgSaveRefused, details)
			return
		}

		self, ok := requireSelf(w, r, tx, uid)
		if !ok {
			return
		}

		var check ownNPICheck
		if number != "" && registry != nil {
			var err error
			if check, err = checkOwnNPI(r.Context(), tx, registry, self, number, req.GoOnWithNPICheckID); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if check.holds() {
				if !dbtx.Commit(w, tx) {
					// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
					return
				}
				refuseNPI(w, check)
				return
			}
		}

		var fields []string
		if number != self.NPI {
			fields = append(fields, fieldNPI)
		}
		if certification != self.Certification {
			fields = append(fields, fieldCertification)
		}
		if len(fields) > 0 {
			if err := saveCredentials(r.Context(), tx, self.ID, number, certification, fields, check.Status); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			return
		}
		apierr.WriteJSON(w, http.StatusOK, CredentialsResponse{NPI: number, Certification: certification, NPIStatus: check.Status})
	}))
}

// MsgSaveRefused is the summary line a refused save carries in
// APIError.Message; the per-field sentences are in Details.
const MsgSaveRefused = "We couldn't save the NPI or certification"

func saveCredentials(ctx context.Context, tx *sql.Tx, staffID, number, certification string, fields []string, status npiregistry.Status) error {
	practiceIDs, err := membershipPracticeIDs(ctx, tx, staffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE staff SET npi = NULLIF($1, ''), certification = NULLIF($2, '') WHERE id = $3`,
		number, certification, staffID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: save credentials: %w", err)
	}
	diff, err := json.Marshal(struct {
		Fields    []string           `json:"fields"`
		NPIStatus npiregistry.Status `json:"npiStatus,omitempty"`
	}{fields, status})
	if err != nil {
		// coverage:ignore reason: a struct of strings always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("staffauth: marshal credentials diff: %w", err)
	}
	for _, practiceID := range practiceIDs {
		if err := activity.Record(ctx, tx, activity.Entry{
			PracticeID:  practiceID,
			SubjectKind: activity.SubjectMembership,
			SubjectID:   staffID,
			Action:      string(activity.ActionCredentialsChanged),
			Diff:        diff,
			Actor:       activity.StaffActor(staffID),
		}, activity.ScopedTo(practiceID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("staffauth: record credentials change: %w", err)
		}
	}
	return nil
}

func membershipPracticeIDs(ctx context.Context, tx *sql.Tx, staffID string) ([]string, error) {
	rows, err := tx.QueryContext(ctx, `SELECT practice_id FROM practice_memberships WHERE staff_id = $1`, staffID)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, fmt.Errorf("staffauth: list membership practices: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var ids []string
	// jscpd:ignore-start -- the id-list scan loop every single-column read repeats; a generic helper for nine lines is the heavier choice
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("staffauth: scan membership practice: %w", err)
		}
		ids = append(ids, id)
	}
	// jscpd:ignore-end
	// coverage:ignore reason: row iteration failure, not exercised by unit tests
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("staffauth: iterate membership practices: %w", err)
	}
	return ids, nil
}
