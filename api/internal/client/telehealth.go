package client

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// ConsentGiven is how a Client gave consent.
type ConsentGiven string

// The two ways a Client gives consent.
const (
	ConsentSpoken  ConsentGiven = "spoken"
	ConsentWritten ConsentGiven = "written"
)

// The refusals recording consent to telehealth gives.
const (
	MsgConsentGivenNeeded = "Choose how consent was given"
	MsgConsentDayNeeded   = "Enter the day consent was given"
	MsgConsentDayFuture   = "The day consent was given must be today or in the past"
	MsgNotedDayNeeded     = "Enter the day it was first written down"
	MsgNotedDayFuture     = "The day it was first written down must be today or in the past"
	MsgNotedDayEarly      = "The day it was first written down must be the day consent was given or later"

	factGiven    = "given"
	factAgreedOn = "agreedOn"
	factNotedOn  = "notedOn"
)

// TelehealthConsentRequest is a Client's consent to Visits by video or phone.
// NotedOn is the day it was first written down, on paper or here.
type TelehealthConsentRequest struct {
	AgreedOn string       `json:"agreedOn"`
	NotedOn  string       `json:"notedOn"`
	Given    ConsentGiven `json:"given"`
}

// TelehealthConsent is the consent that stands, and who recorded it.
type TelehealthConsent struct {
	AgreedOn       string       `json:"agreedOn"`
	NotedOn        string       `json:"notedOn"`
	Given          ConsentGiven `json:"given"`
	RecordedByName string       `json:"recordedByName"`
	RecordedAt     time.Time    `json:"recordedAt"`
}

// TelehealthConsentAsked is what a Client's record shows about consent to
// telehealth, where a payer of the Client's care asks for it or one is on
// record. Tell is what the payer says the Client is told first.
type TelehealthConsentAsked struct {
	PayerName string             `json:"payerName,omitempty"`
	Tell      []string           `json:"tell"`
	OnRecord  *TelehealthConsent `json:"onRecord,omitzero"`
}

// ReadTelehealthConsent is the consent a Client last gave, or nil.
func ReadTelehealthConsent(ctx context.Context, tx *sql.Tx, clientID string) (*TelehealthConsent, error) {
	var t TelehealthConsent
	err := tx.QueryRowContext(ctx,
		`SELECT t.agreed_on::text, t.noted_on::text, t.given, COALESCE(s.name, $2), t.recorded_at
		   FROM telehealth_consents t LEFT JOIN staff s ON s.id = t.recorded_by AND s.deleted_at IS NULL
		  WHERE t.client_id = $1 ORDER BY t.recorded_at DESC, t.id DESC LIMIT 1`, clientID, activity.DepartedStaffName,
	).Scan(&t.AgreedOn, &t.NotedOn, &t.Given, &t.RecordedByName, &t.RecordedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil //nolint:nilnil // no consent is an answer, not a failure
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read telehealth consent: %w", err)
	}
	return &t, nil
}

func telehealthConsentAsked(ctx context.Context, tx *sql.Tx, clientID string) (*TelehealthConsentAsked, error) {
	onRecord, err := ReadTelehealthConsent(ctx, tx, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	states, err := medicaidStates(ctx, tx, clientID, "medicaid_ffs")
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	for _, state := range states {
		if payer, ok := payerrates.Must().Medicaid(state); ok && payer.TelehealthConsent != nil {
			return &TelehealthConsentAsked{PayerName: payer.Name, Tell: payer.TelehealthConsent.Tell, OnRecord: onRecord}, nil
		}
	}
	if onRecord == nil {
		return nil, nil //nolint:nilnil // nobody asks and nothing is on record
	}
	return &TelehealthConsentAsked{OnRecord: onRecord}, nil
}

// TelehealthConsentHandler records that a Client agreed to Visits by video or
// phone. The newest record stands, so a wrong day is put right by recording it
// again.
func TelehealthConsentHandler() apierr.Endpoint[TelehealthConsent] {
	return recordOnClient(clientstanding.ActRecordTelehealthConsent.Require, TelehealthConsentRequest.wrong, recordTelehealthConsent, ReadTelehealthConsent)
}

func recordTelehealthConsent(ctx context.Context, c staffauth.Call, req TelehealthConsentRequest) error {
	if _, err := c.Tx.ExecContext(ctx,
		`INSERT INTO telehealth_consents (practice_id, client_id, agreed_on, noted_on, given, recorded_by, recorded_at) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		c.PracticeID, c.ClientID, req.AgreedOn, req.NotedOn, req.Given, c.StaffID, clock.Now(ctx)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: record telehealth consent: %w", err)
	}
	return recordEvent(ctx, c.Tx, c.PracticeID, c.ClientID, eventTelehealthConsent,
		map[string]change{factAgreedOn: {To: req.AgreedOn}, factNotedOn: {To: req.NotedOn}, factGiven: {To: req.Given}}, c.StaffID)
}

func (req TelehealthConsentRequest) wrong(today string) (field, message string) {
	if req.Given != ConsentSpoken && req.Given != ConsentWritten {
		return factGiven, MsgConsentGivenNeeded
	}
	if _, err := time.Parse(time.DateOnly, req.AgreedOn); err != nil {
		return factAgreedOn, MsgConsentDayNeeded
	}
	if req.AgreedOn > today {
		return factAgreedOn, MsgConsentDayFuture
	}
	if _, err := time.Parse(time.DateOnly, req.NotedOn); err != nil {
		return factNotedOn, MsgNotedDayNeeded
	}
	if req.NotedOn > today {
		return factNotedOn, MsgNotedDayFuture
	}
	if req.NotedOn < req.AgreedOn {
		return factNotedOn, MsgNotedDayEarly
	}
	return "", ""
}
