// Package claimsagreement is a Practice's agreement to bill an insurer
// through DoulaCloud (#3465, spec #3461): its Owner accepts the business
// associate agreement and, in the same act, consents to the clearinghouse
// signing enrollment forms for the Practice. Nothing covered happens
// before that: an eligibility check, a Payer enrollment request and a
// claim submission each call RequireClaimsAgreement, and a Payer
// enrollment request also calls RequireSigningConsent.
//
// The record is Activity, the way Terms agreement is (ADR-0053): one
// baa_accepted row naming both versions, and one signing_consent_withdrawn
// row when the Owner takes the consent back. The newest of the two rows
// says whether the consent stands. Plain text, never sealed: the record
// of an agreement outlives the Owner's login.
package claimsagreement

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientip"
	"doula-cloud/api/internal/clock"
)

// BAAVersion is the version of the Terms of Service whose business
// associate agreement an Owner accepts. The agreement is a section of
// those Terms, not a document of its own, so the version is the date that
// version of the Terms takes effect (legal.Terms, #3409). A later version
// satisfies the gate: its text holds every earlier one.
const BAAVersion = "2026-12-26"

// ConsentVersion is the version of the clearinghouse signing consent
// printed on Billing setup. The Terms do not carry this consent, so it has
// its own version, the date its wording was set.
const ConsentVersion = "2026-12-15"

// ConsentText is the consent as the Owner reads it before she accepts.
// The page prints what the server holds, so the words and ConsentVersion
// cannot drift apart.
const ConsentText = "You consent to Stedi, the clearinghouse DoulaCloud uses, signing enrollment forms for this Practice with the Payers you ask to enroll with. DoulaCloud files a form only for a Payer you ask for. You can withdraw this consent on this page at any time, and DoulaCloud then files no new enrollment form."

// The Activity actions this package writes against the Practice.
const (
	actionAccepted  = string(activity.ActionBAAAccepted)
	actionWithdrawn = string(activity.ActionSigningConsentWithdrawn)
)

const (
	msgAgreementRequired      = "The business associate agreement has not been accepted. Accept it in Claims in Settings"
	msgAgreementRequiredToAsk = "The business associate agreement has not been accepted. Ask an Owner to accept it in Claims in Settings"
	msgConsentWithdrawn       = "Consent for the clearinghouse to sign for this Practice was withdrawn. Give it again in Claims in Settings"
	msgConsentWithdrawnToAsk  = "The Owner withdrew consent for the clearinghouse to sign for this Practice. Ask an Owner to give it again in Claims in Settings"
	msgStaleVersions          = "The agreement changed while this page was open. Reload Claims and read it again"
)

// ErrClaimsAgreementRequired is the refusal of an act that needs the
// agreement and finds none accepted.
var ErrClaimsAgreementRequired = errors.New("claimsagreement: the business associate agreement is not accepted")

// ErrSigningConsentWithdrawn is the refusal of a Payer enrollment request
// after the Owner withdrew the consent for the clearinghouse to sign.
var ErrSigningConsentWithdrawn = errors.New("claimsagreement: signing consent is withdrawn")

// Status is what Billing setup reads and the gate decides from.
type Status struct {
	// Accepted is true when an Owner has accepted a version of the
	// agreement at or after BAAVersion.
	Accepted bool `json:"accepted"`
	// ConsentWithdrawn is true when the newest of the two acts is the
	// withdrawal. An Owner who accepts again gives the consent again.
	ConsentWithdrawn bool `json:"consentWithdrawn"`
	// BAAVersion, ConsentVersion and ConsentText are what an acceptance
	// made now would record.
	BAAVersion     string `json:"baaVersion"`
	ConsentVersion string `json:"consentVersion"`
	ConsentText    string `json:"consentText"`
	// AcceptedBy and AcceptedAt name the newest acceptance; WithdrawnBy
	// and WithdrawnAt the newest withdrawal. Empty when there is none.
	AcceptedBy  string `json:"acceptedBy"`
	AcceptedAt  string `json:"acceptedAt"`
	WithdrawnBy string `json:"withdrawnBy"`
	WithdrawnAt string `json:"withdrawnAt"`
}

type acceptedDiff struct {
	BAAVersion     string `json:"baaVersion"`
	ConsentVersion string `json:"consentVersion"`
	IPAddress      string `json:"ipAddress"`
}

type withdrawnDiff struct {
	ConsentVersion string `json:"consentVersion"`
}

const selectActs = `
SELECT a.action, a.diff, a.created_at, COALESCE(s.name, '')
  FROM activity a
  LEFT JOIN staff s ON s.id = a.actor_staff_id
 WHERE a.practice_id = $1 AND a.subject_kind = 'practice' AND a.subject_id = $1
   AND a.action IN ($2, $3)
 ORDER BY a.created_at DESC, a.id DESC`

// Read answers the Practice's agreement status from its Activity.
func Read(ctx context.Context, tx *sql.Tx, practiceID string) (Status, error) {
	st := Status{BAAVersion: BAAVersion, ConsentVersion: ConsentVersion, ConsentText: ConsentText}
	rows, err := tx.QueryContext(ctx, selectActs, practiceID, actionAccepted, actionWithdrawn)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Status{}, fmt.Errorf("claimsagreement: read acts: %w", err)
	}
	defer func() { _ = rows.Close() }()
	first := true
	for rows.Next() {
		var (
			action, by string
			diff       []byte
			at         time.Time
		)
		if err := rows.Scan(&action, &diff, &at, &by); err != nil {
			// coverage:ignore reason: four plain columns always scan
			return Status{}, fmt.Errorf("claimsagreement: scan act: %w", err)
		}
		stamp := at.UTC().Format(time.RFC3339)
		switch action {
		case actionWithdrawn:
			if first {
				st.ConsentWithdrawn = true
			}
			if st.WithdrawnAt == "" {
				st.WithdrawnBy, st.WithdrawnAt = by, stamp
			}
		case actionAccepted:
			var d acceptedDiff
			if err := json.Unmarshal(diff, &d); err == nil && d.BAAVersion >= BAAVersion {
				st.Accepted = true
			}
			if st.AcceptedAt == "" {
				st.AcceptedBy, st.AcceptedAt = by, stamp
			}
		}
		first = false
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return Status{}, fmt.Errorf("claimsagreement: iterate acts: %w", err)
	}
	return st, nil
}

// Covered reports whether the Practice is a HIPAA covered entity as far as
// DoulaCloud knows: an Owner has accepted the business associate agreement,
// whichever version. RequireClaimsAgreement lets no eligibility check, Payer
// enrollment or Claim go before that, so no Practice is covered through
// DoulaCloud without it. A Practice that takes the signing consent back, or
// has a later version still to accept, is covered all the same. A Deletion
// asks it before it decides what to erase (#4696, ADR-0031).
func Covered(ctx context.Context, tx *sql.Tx, practiceID string) (bool, error) {
	var covered bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM activity WHERE practice_id = $1 AND subject_kind = 'practice' AND subject_id = $1 AND action = $2)`,
		practiceID, actionAccepted).Scan(&covered); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("claimsagreement: read whether the Practice is covered: %w", err)
	}
	return covered, nil
}

// RequireClaimsAgreement is the one server check every covered act calls
// first: an eligibility check, a Payer enrollment request and a claim
// submission. It returns ErrClaimsAgreementRequired until an Owner has
// accepted, and any other error is a failed read. Pass the error to
// WriteRefusal to answer the caller with the refusal that names the Owner
// and Billing setup.
func RequireClaimsAgreement(ctx context.Context, tx *sql.Tx, practiceID string) error {
	st, err := Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if !st.Accepted {
		return ErrClaimsAgreementRequired
	}
	return nil
}

// RequireSigningConsent is RequireClaimsAgreement plus the consent for the
// clearinghouse to sign: a Payer enrollment request calls it. It returns
// ErrClaimsAgreementRequired before an acceptance and
// ErrSigningConsentWithdrawn after the Owner takes the consent back.
func RequireSigningConsent(ctx context.Context, tx *sql.Tx, practiceID string) error {
	st, err := Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	switch {
	case !st.Accepted:
		return ErrClaimsAgreementRequired
	case st.ConsentWithdrawn:
		return ErrSigningConsentWithdrawn
	}
	return nil
}

// ConsentWithdrawn reports whether the Owner withdrew the consent and has
// not given it again. A Payer enrollment already filed asks it before it
// goes on to a step that signs.
func ConsentWithdrawn(ctx context.Context, tx *sql.Tx, practiceID string) (bool, error) {
	st, err := Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, err
	}
	return st.ConsentWithdrawn, nil
}

// WriteRefusal writes the 409 for a refusal either Require function
// returned and reports true. It writes nothing and reports false for any
// other error, which is the caller's to answer. Only an Owner accepts the
// agreement or gives the consent, so an Owner is told to do it and anyone
// else to ask one.
func WriteRefusal(w http.ResponseWriter, err error, isOwner bool) bool {
	switch {
	case errors.Is(err, ErrClaimsAgreementRequired):
		apierr.Write(w, http.StatusConflict, apierr.CodeClaimsAgreementRequired, ownerOrAsk(isOwner, msgAgreementRequired, msgAgreementRequiredToAsk), nil)
	case errors.Is(err, ErrSigningConsentWithdrawn):
		apierr.Write(w, http.StatusConflict, apierr.CodeClaimsAgreementRequired, ownerOrAsk(isOwner, msgConsentWithdrawn, msgConsentWithdrawnToAsk), nil)
	default:
		return false
	}
	return true
}

func ownerOrAsk(isOwner bool, owner, other string) string {
	if isOwner {
		return owner
	}
	return other
}

func record(ctx context.Context, tx *sql.Tx, practiceID, staffID, action string, diff any) error {
	body, err := json.Marshal(diff)
	if err != nil {
		// coverage:ignore reason: json.Marshal of a struct of strings cannot fail
		return fmt.Errorf("claimsagreement: marshal %s diff: %w", action, err)
	}
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectPractice,
		SubjectID:   practiceID,
		Action:      action,
		Diff:        body,
		Actor:       activity.StaffActor(staffID),
		CreatedAt:   clock.Now(ctx),
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("claimsagreement: record %s: %w", action, err)
	}
	return nil
}

func accept(ctx context.Context, tx *sql.Tx, r *http.Request, practiceID, staffID string) error {
	if err := record(ctx, tx, practiceID, staffID, actionAccepted, acceptedDiff{
		BAAVersion:     BAAVersion,
		ConsentVersion: ConsentVersion,
		IPAddress:      clientip.From(r),
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE clearinghouse_consent_withdrawals SET given_again_by = $2, given_again_at = $3
		  WHERE practice_id = $1 AND given_again_at IS NULL`,
		practiceID, staffID, clock.Now(ctx)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("claimsagreement: record consent given again: %w", err)
	}
	return nil
}

func withdraw(ctx context.Context, tx *sql.Tx, practiceID, staffID string) error {
	if err := record(ctx, tx, practiceID, staffID, actionWithdrawn, withdrawnDiff{ConsentVersion: ConsentVersion}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	// The clearinghouse takes this only as an email, so ops lists the row as a
	// notice an operator owes it (#3490).
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO clearinghouse_consent_withdrawals (practice_id, withdrawn_by, withdrawn_at) VALUES ($1, $2, $3)`,
		practiceID, staffID, clock.Now(ctx)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("claimsagreement: record withdrawal notice: %w", err)
	}
	return nil
}
