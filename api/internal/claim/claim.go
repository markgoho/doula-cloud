// Package claim is a Practice's request to a Payer for payment for care on an
// Engagement (#3473, spec #3461, GLOSSARY "Claim"). This slice is the draft:
// lines filled from the rates file for each Visit's date of service, the
// refusals a Claim must clear before it can be sent (Check, which the send
// calls too), and the hold that keeps one Visit on one Claim or Superbill.
// Versions, the patient control number and the freeze are in the schema so
// the send freezes a version; nothing here transmits.
package claim

import (
	"context"
	"crypto/rand"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// Status is where a version of a Claim stands in being written: still being
// built, or sent and never edited again.
type Status string

// ServiceID is which service a Claim line bills, the id the rates file gives it.
type ServiceID string

const (
	doulaRole              = "doula"
	serviceBirth ServiceID = "birth"
	serviceVisit ServiceID = "perinatal"

	diffClaimID   = "claimId"
	diffLineCount = "lineCount"
	diffPayerID   = "payerId"
	diffLineID    = "lineId"
	maxVisits     = 50

	// FrequencyOriginal is a new claim's frequency code: the first version, and
	// a denied Claim going again to a payer that takes it as new (#3863).
	FrequencyOriginal = "1"
	// FrequencyCorrection is a replacement version's code (#3475).
	FrequencyCorrection = "7"
	// FrequencyVoid is a void version's code (#3475).
	FrequencyVoid = "8"

	// StatusDraft is a version a person is still building.
	StatusDraft Status = "draft"
	// StatusFrozen is a version that was sent and is never edited.
	StatusFrozen Status = "frozen"
)

// The refusals a write gives.
const (
	MsgNotAllowed       = "Only a Practice Owner, Admin or Doula can work with a Claim"
	MsgOwnVisitsOnly    = "You can claim only the Visits you rendered"
	MsgVisitNotHere     = "Choose Visits on this Engagement"
	MsgPickVisits       = "Choose at least one Visit to claim"
	MsgTooManyVisits    = "Choose 50 Visits or fewer for one Claim"
	MsgAlreadyBilled    = "A Visit you chose is already on a Claim or a Superbill that is not void"
	MsgVisitNotYet      = "A Visit you chose is not over yet. A Claim can only bill care already given"
	MsgNoPayer          = "No Payer covers the date of a Visit you chose. Record who pays on the Engagement first"
	MsgPayerNotBillable = "DoulaCloud cannot send Claims to this Payer yet"
	MsgTwoPayers        = "The Visits you chose were paid for by different Payers. Draft a Claim for each"
	MsgClaimNotFound    = "Claim not found"
	MsgNotADraft        = "This Claim has been sent, so its lines cannot be changed"
	MsgNotABirthLine    = "Only a birth line carries the attestation"
	MsgNoAttestation    = "This Payer does not ask for an attestation that a licensed practitioner attended the birth"
	MsgNoLines          = "This Claim has no Visits on it, so nothing can be sent"
	MsgVisitStillPaid   = "The payer has not accepted the withdrawal of an earlier Claim for this Visit"
	MsgOnlyRenderer     = "Only the Doula who rendered this care can attest to it"
)

// Problem is one thing standing between a Claim and being sent, in words a
// person reads. LineID names the line it is about, empty for the whole Claim.
// Overridable is true for the two the sender can answer with a statement: a
// Payer that could not be confirmed because the check was down (#3474), and a
// remittance enrollment that is not live (#3868).
type Problem struct {
	Code        string `json:"code"`
	Text        string `json:"text"`
	LineID      string `json:"lineId,omitempty"`
	Overridable bool   `json:"overridable,omitempty"`
}

// Line is one line of a Claim version as Staff read it.
type Line struct {
	LineID           string    `json:"lineId"`
	VisitID          string    `json:"visitId"`
	ServiceDate      string    `json:"serviceDate"`
	ServiceID        ServiceID `json:"serviceId"`
	ProcedureCode    string    `json:"procedureCode"`
	Modifiers        []string  `json:"modifiers"`
	Units            int       `json:"units"`
	PlaceOfService   string    `json:"placeOfService"`
	DiagnosisCode    string    `json:"diagnosisCode"`
	RenderingStaffID string    `json:"renderingStaffId"`
	RenderingName    string    `json:"renderingName"`
	RenderingNPI     *string   `json:"renderingNpi,omitempty"`
	// RenderingHasLeft is true once the Doula's Membership here has ended.
	RenderingHasLeft bool `json:"renderingHasLeft,omitzero"`
	// SentUnderName is the Doula the corrected version named for this Visit,
	// present on a correction whose Visit has moved to another since.
	SentUnderName *string `json:"sentUnderName,omitempty"`
	// DoulaChange is set where the payer paid this Visit under another NPI and
	// takes that change only as a new Claim.
	DoulaChange       *DoulaChange       `json:"doulaChange,omitempty"`
	Minutes           *int               `json:"minutes,omitempty"`
	PayerID           string             `json:"payerId"`
	PayerName         string             `json:"payerName"`
	Region            string             `json:"region"`
	RegionPlace       *string            `json:"regionPlace,omitempty"`
	RateCents         *int               `json:"rateCents,omitempty"`
	ExpectedCents     *int               `json:"expectedCents,omitempty"`
	RateEffectiveFrom *string            `json:"rateEffectiveFrom,omitempty"`
	Limits            []payerrates.Limit `json:"limits"`
	// AsksAttestation is true on a birth line whose Payer asks the Doula to
	// attest that a licensed practitioner attended.
	AsksAttestation bool       `json:"asksAttestation,omitzero"`
	AttestedAt      *time.Time `json:"practitionerAttestedAt,omitempty"`
	AttestedByName  *string    `json:"practitionerAttestedByName,omitempty"`
	// ExceptionOptions is what a person can state on a draft line the Payer
	// wants in person, and Exception what was stated.
	ExceptionOptions []payerrates.Exception `json:"exceptionOptions,omitempty"`
	Exception        *StatedException       `json:"exception,omitempty"`
	// ChargeCents is the Practice's customary charge for the whole line, read
	// live on a draft and fixed when the version freezes.
	ChargeCents *int `json:"chargeCents,omitempty"`
	// NowOnClaimID is the Claim the Visit has gone to since this one let it go.
	NowOnClaimID *string `json:"nowOnClaimId,omitempty"`
	// IsRemoved is true on a sent Claim whose Visit was taken off it and is on
	// no other Claim.
	IsRemoved bool `json:"isRemoved,omitzero"`
	// PaidOnClaimID is an earlier Claim the payer still holds as paid for this
	// Visit: it refused a withdrawal it had first accepted (#4194).
	PaidOnClaimID *string `json:"paidOnClaimId,omitempty"`
	// IsOnSuperbill is true on that earlier Claim where a Superbill has the Visit.
	IsOnSuperbill bool `json:"isOnSuperbill,omitzero"`
	// TimelyBy is the last day to send in time and DaysLeft the days from
	// today to it, both absent where the rates file states no window.
	TimelyBy *string `json:"timelyBy,omitempty"`
	DaysLeft *int    `json:"daysLeft,omitempty"`
	// RuleIDs name the View's Rules behind this line's amount and limits.
	RuleIDs []string `json:"ruleIds"`
	// Paid is what the payer settled on this line, absent until it has.
	Paid *LinePaid `json:"paid,omitempty"`

	// filingName is the Doula as the payer is told: frozen with the version,
	// and never the words RenderingName shows for a deleted login.
	filingName string
	// loginDeleted is true where the login is gone and, on a draft, no sent
	// Claim holds the name and NPI to file under.
	loginDeleted bool
	// wasFiled is true on a draft where a sent Claim named this Doula to this
	// Payer for this Visit and date.
	wasFiled  bool
	programID string
	periodID  string
	// holder is the Claim that holds the Visit now, empty where none does.
	holder   string
	next     *payerrates.Payer
	nextDate string
	// unbillable is set where no Payer DoulaCloud can send to covers the Visit now.
	unbillable *RemovableVisit
}

// View is the version a Claim stands on, its newest but for a withdrawal the
// payer refused, with what stands between it and sending.
type View struct {
	ClaimID              string    `json:"claimId"`
	EngagementID         string    `json:"engagementId"`
	VersionID            string    `json:"versionId"`
	Version              int       `json:"version"`
	FrequencyCode        string    `json:"frequencyCode"`
	PatientControlNumber string    `json:"patientControlNumber"`
	Status               Status    `json:"status"`
	CreatedAt            time.Time `json:"createdAt"`
	Lines                []Line    `json:"lines"`
	// Problems are the refusals the send would give; empty means ready.
	Problems []Problem `json:"problems"`
	// Warnings are limits the rates file cannot model and facts it lacks.
	Warnings []string `json:"warnings"`
	// EnrollmentPending is true when the Payer needs a claims enrollment and
	// the Practice has no live one yet: the draft stands and the lines'
	// DaysLeft says how long it has.
	EnrollmentPending bool `json:"enrollmentPending"`
	// Submission is what became of the send, absent for a draft.
	Submission *Submission `json:"submission,omitempty"`
	// ClaimStatus is where the Claim stands: one label, reason, action and
	// deadline (#3475).
	ClaimStatus Standing `json:"claimStatus"`
	// Correction is what the person opening a sent Claim as a correction needs:
	// the version it replaces and the field the payer named (#3476).
	Correction *Correction `json:"correction,omitempty"`
	// Late is the question a Claim past the payer's filing window asks before
	// it is sent (#3864), absent on one that is in time or cannot be sent now.
	Late *Late `json:"late,omitempty"`
	// Mailing is what recording a mailing asks where Late does not say it: on a
	// Claim that can no longer go but may have been mailed in time, and on one
	// already mailed (#4232).
	Mailing *MailingQuestion `json:"mailing,omitempty"`
	// NextPayers are the Payers that cover Visits on this Claim now in place of
	// its own (#4080), absent while its own Payer has yet to answer.
	NextPayers []NextPayer `json:"nextPayers,omitempty"`
	// Rules are what stands behind the lines' amounts and limits, each once.
	Rules []payerrates.ShownRule `json:"rules"`
	// Removable is the Visits no Claim can carry now, absent where there are none
	// or the payer has not decided this Claim.
	Removable *Removable `json:"removable,omitempty"`
	// RefusedWithdrawals are the withdrawals the payer did not accept, newest
	// first. The Claim stands on the version before them (#4146).
	RefusedWithdrawals []RefusedWithdrawal `json:"refusedWithdrawals,omitempty"`
	// SpokenAnswers are what the payer said by phone (#3929) or on paper
	// (#4234), as a person typed it, newest first.
	SpokenAnswers []SpokenAnswer `json:"spokenAnswers,omitempty"`
	// ReviewSteps are what a person recorded about the payer's review of the
	// Claim, newest first (#4233).
	ReviewSteps []ReviewStep `json:"reviewSteps,omitempty"`

	follows bool
	// newest is the Claim's highest version number, above Version once the payer
	// has refused a withdrawal.
	newest int
}

// isCorrection is true for a version made to follow one the payer decided,
// whichever frequency code it goes with.
func (v View) isCorrection() bool { return v.follows && v.FrequencyCode != FrequencyVoid }

// Summary is one row of an Engagement's Claim list.
type Summary struct {
	ClaimID   string    `json:"claimId"`
	Version   int       `json:"version"`
	Status    Status    `json:"status"`
	LineCount int       `json:"lineCount"`
	CreatedAt time.Time `json:"createdAt"`
	// FirstServiceDate and LastServiceDate are the dates of service the Claim
	// covers; ExpectedCents is the sum of its lines' expected amounts, absent
	// when no line has one.
	FirstServiceDate string `json:"firstServiceDate"`
	LastServiceDate  string `json:"lastServiceDate"`
	ExpectedCents    *int64 `json:"expectedCents,omitempty"`
	// StatusState and StatusLabel are where the Claim stands (#3475).
	StatusState State  `json:"statusState"`
	StatusLabel string `json:"statusLabel"`
	StatusSince string `json:"statusSince,omitempty"`
}

// ListResponse is an Engagement's Claims, newest first.
type ListResponse struct {
	Items []Summary `json:"items"`
}

// CreateRequest names the Visits to draft a Claim from.
type CreateRequest struct {
	VisitIDs []string `json:"visitIds"`
}

func wrap(err error) error {
	if err == nil {
		return nil
	}
	// coverage:ignore reason: only a DB failure is wrapped, not exercised by unit tests
	return fmt.Errorf("claim: %w", err)
}

func internalError(w http.ResponseWriter) {
	// coverage:ignore reason: only reached on a DB failure, not exercised by unit tests
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

func refuse(w http.ResponseWriter, message string) {
	apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, message, nil)
}

// MayRead is the role a Claim's reads ask, beyond reaching its Engagement:
// Owner, Admin or Doula.
func MayRead(reader staffauth.Reader) bool {
	return reader.IsOwnerOrAdmin() || reader.Has(doulaRole)
}

// refuseRole writes the 403 for Staff who are not Owner, Admin or Doula. A
// contractor Doula holds the Doula role and reaches only an Engagement she is
// attached to: the mount's AttachingWrite and EngagementReach narrow that.
func refuseRole(w http.ResponseWriter, reader staffauth.Reader) bool {
	if MayRead(reader) {
		return false
	}
	apierr.WriteError(w, MsgNotAllowed, http.StatusForbidden)
	return true
}

func lockEngagement(ctx context.Context, tx *sql.Tx, engagementID string) error {
	_, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "superbill-draft:"+engagementID)
	return wrap(err)
}

const pcnAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"

// newPCN is a patient control number: 16 characters of A-Z and 0-9, under the
// 17 the 837P allows.
func newPCN() (string, error) {
	raw := make([]byte, 16)
	if _, err := rand.Read(raw); err != nil {
		// coverage:ignore reason: crypto/rand does not fail on a working system
		return "", fmt.Errorf("claim: patient control number: %w", err)
	}
	for i, b := range raw {
		raw[i] = pcnAlphabet[int(b)%len(pcnAlphabet)]
	}
	return string(raw), nil
}
