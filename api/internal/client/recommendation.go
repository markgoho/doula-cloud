package client

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

// The refusals recording a written recommendation gives.
const (
	MsgPractitionerNameNeeded = "Enter the practitioner's first and last name"
	MsgPractitionerNameLong   = "The practitioner's name must be 200 characters or fewer"
	MsgLicenseNumberNeeded    = "Enter the practitioner's license number"
	MsgLicenseNumberLong      = "The license number must be 40 characters or fewer"
	MsgSignedDayNeeded        = "Enter the day it was signed"
	MsgSignedDayFuture        = "The day it was signed must be today or in the past"

	factPractitionerName = "practitionerName"
	factLicenseNumber    = "licenseNumber"
	factSignedOn         = "signedOn"

	maxPractitionerName = 200
	maxLicenseNumber    = 40
)

// WrittenRecommendationRequest is what a licensed practitioner's signed
// recommendation for doula care says.
type WrittenRecommendationRequest struct {
	PractitionerName string `json:"practitionerName"`
	LicenseNumber    string `json:"licenseNumber"`
	SignedOn         string `json:"signedOn"`
}

// WrittenRecommendation is a recommendation on record, and who recorded it.
type WrittenRecommendation struct {
	RecommendationID string    `json:"recommendationId"`
	PractitionerName string    `json:"practitionerName"`
	LicenseNumber    string    `json:"licenseNumber"`
	SignedOn         string    `json:"signedOn"`
	RecordedByName   string    `json:"recordedByName"`
	RecordedAt       time.Time `json:"recordedAt"`
}

// StandingOrderDay is the last day of a payer's newest standing order, and
// whether an order covers today.
type StandingOrderDay struct {
	LastDay     string `json:"lastDay"`
	CoversToday bool   `json:"coversToday"`
}

// RecommendationAsked is what a Client's record shows about the recommendation
// a payer of the Client's care asks for. Holds is what the payer says a written
// one has on it.
type RecommendationAsked struct {
	PayerName     string                 `json:"payerName,omitempty"`
	Holds         []string               `json:"holds"`
	StandingOrder *StandingOrderDay      `json:"standingOrder,omitempty"`
	OnRecord      *WrittenRecommendation `json:"onRecord,omitempty"`
}

// ReadWrittenRecommendation is the recommendation last recorded for a Client
// among those signed from one day through another, or nil.
func ReadWrittenRecommendation(ctx context.Context, tx *sql.Tx, clientID, from, to string) (*WrittenRecommendation, error) {
	var rec WrittenRecommendation
	err := tx.QueryRowContext(ctx,
		`SELECT r.id, r.practitioner_name, r.license_number, r.signed_on::text, COALESCE(s.name, $2), r.recorded_at
		   FROM written_recommendations r LEFT JOIN staff s ON s.id = r.recorded_by AND s.deleted_at IS NULL
		  WHERE r.client_id = $1 AND r.signed_on BETWEEN COALESCE(NULLIF($3, '')::date, '-infinity') AND COALESCE(NULLIF($4, '')::date, 'infinity')
		  ORDER BY r.recorded_at DESC, r.id DESC LIMIT 1`, clientID, activity.DepartedStaffName, from, to,
	).Scan(&rec.RecommendationID, &rec.PractitionerName, &rec.LicenseNumber, &rec.SignedOn, &rec.RecordedByName, &rec.RecordedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil //nolint:nilnil // no recommendation is an answer, not a failure
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read written recommendation: %w", err)
	}
	return &rec, nil
}

func recommendationAsked(ctx context.Context, tx *sql.Tx, practiceID, clientID string) (*RecommendationAsked, error) {
	onRecord, err := ReadWrittenRecommendation(ctx, tx, clientID, "", "")
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	states, err := medicaidStates(ctx, tx, clientID, "medicaid_ffs", "medicaid_managed_care")
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	for _, state := range states {
		payer, ok := payerrates.Must().Medicaid(state)
		if !ok || payer.WrittenRecommendation == nil {
			continue
		}
		today, err := practicetimezone.Today(ctx, tx, practiceID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, fmt.Errorf("client: read today: %w", err)
		}
		_, covered := payer.StandingOrderOn(string(today))
		return &RecommendationAsked{
			PayerName: payer.Name, Holds: payer.WrittenRecommendation.Holds, OnRecord: onRecord,
			StandingOrder: &StandingOrderDay{LastDay: payer.StandingOrders[len(payer.StandingOrders)-1].To, CoversToday: covered},
		}, nil
	}
	if onRecord == nil {
		return nil, nil //nolint:nilnil // nobody asks and nothing is on record
	}
	return &RecommendationAsked{Holds: []string{}, OnRecord: onRecord}, nil
}

// medicaidStates is the states whose Medicaid pays, or paid, for a Client's
// care, through the kinds of payer named.
func medicaidStates(ctx context.Context, tx *sql.Tx, clientID string, kinds ...string) ([]string, error) {
	var states string
	if err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(string_agg(DISTINCT p.jurisdiction, ' '), '') FROM payer_periods p JOIN engagements e ON e.id = p.engagement_id
		  WHERE e.client_id = $1 AND p.kind::text = ANY($2)`, clientID, kinds).Scan(&states); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read the states whose Medicaid pays: %w", err)
	}
	return slices.Collect(strings.FieldsSeq(states)), nil
}

// WrittenRecommendationHandler records a licensed practitioner's written
// recommendation. The newest record of a pregnancy stands, so a mistake is put
// right by recording it again.
func WrittenRecommendationHandler() apierr.Endpoint[WrittenRecommendation] {
	return recordOnClient(clientstanding.ActRecordRecommendation.Require, WrittenRecommendationRequest.wrong, recordWrittenRecommendation,
		func(ctx context.Context, tx *sql.Tx, clientID string) (*WrittenRecommendation, error) {
			return ReadWrittenRecommendation(ctx, tx, clientID, "", "")
		})
}

func recordWrittenRecommendation(ctx context.Context, c staffauth.Call, req WrittenRecommendationRequest) error {
	name, license := strings.TrimSpace(req.PractitionerName), strings.TrimSpace(req.LicenseNumber)
	if _, err := c.Tx.ExecContext(ctx,
		`INSERT INTO written_recommendations (practice_id, client_id, practitioner_name, license_number, signed_on, recorded_by, recorded_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		c.PracticeID, c.ClientID, name, license, req.SignedOn, c.StaffID, clock.Now(ctx)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: record written recommendation: %w", err)
	}
	return recordEvent(ctx, c.Tx, c.PracticeID, c.ClientID, eventRecommendation,
		map[string]change{factPractitionerName: {To: name}, factLicenseNumber: {To: license}, factSignedOn: {To: req.SignedOn}}, c.StaffID)
}

func (req WrittenRecommendationRequest) wrong(today string) (field, message string) {
	name, license := strings.TrimSpace(req.PractitionerName), strings.TrimSpace(req.LicenseNumber)
	switch {
	case name == "":
		return factPractitionerName, MsgPractitionerNameNeeded
	case utf8.RuneCountInString(name) > maxPractitionerName:
		return factPractitionerName, MsgPractitionerNameLong
	case license == "":
		return factLicenseNumber, MsgLicenseNumberNeeded
	case utf8.RuneCountInString(license) > maxLicenseNumber:
		return factLicenseNumber, MsgLicenseNumberLong
	}
	if _, err := time.Parse(time.DateOnly, req.SignedOn); err != nil {
		return factSignedOn, MsgSignedDayNeeded
	}
	if req.SignedOn > today {
		return factSignedOn, MsgSignedDayFuture
	}
	return "", ""
}

// recordOnClient is the endpoint that adds one record to a Client: it refuses
// what is wrong with the request, records it, and answers with what now stands.
func recordOnClient[Req, Out any](
	allow func(http.ResponseWriter, *http.Request, *sql.Tx, string) bool,
	wrong func(Req, string) (string, string),
	record func(context.Context, staffauth.Call, Req) error,
	read func(context.Context, *sql.Tx, string) (*Out, error),
) apierr.Endpoint[Out] {
	return staffauth.HandlerOf(func(w apierr.Reply[Out], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		var req Req
		if !apierr.DecodeJSON(w, r, &req) {
			// coverage:ignore reason: DecodeJSON has written the refusal; its own tests cover every bad body
			return
		}
		if !allow(w, r, c.Tx, c.ClientID) {
			return
		}
		today, err := practicetimezone.Today(ctx, c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if field, message := wrong(req, string(today)); message != "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, field, message)
			return
		}
		if err := record(ctx, c, req); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		onRecord, err := read(ctx, c.Tx, c.ClientID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusCreated, *onRecord)
	}, staffauth.Client())
}
