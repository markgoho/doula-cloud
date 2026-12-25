package payments

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"

	"github.com/google/uuid"
)

const (
	// MsgMedicaidInvoiceRefused is the refusal of an Invoice on an
	// Engagement with a Medicaid Payer (#3478). A Client may be charged only
	// the patient responsibility the payer states, and under Medicaid that
	// is nothing (42 CFR 447.15).
	MsgMedicaidInvoiceRefused = "Medicaid pays for this Client's care, so no Invoice can be raised for it. Medicaid-covered care costs the Client nothing."
	// MsgMedicaidOverrideRefused is what a Doula who names a service is
	// told: an Owner or an Admin states that one is not covered (#4604).
	MsgMedicaidOverrideRefused = "Only an Owner or Admin can say an Invoice is for a service Medicaid does not cover. Ask one of them to raise it."
	// MsgMedicaidServiceTooLong is the service the caller wrote in, past the
	// length one line of the record can hold.
	MsgMedicaidServiceTooLong = "Write the service in 200 characters or fewer"

	fieldNotCoveredService = "notCoveredService"
	maxNotCoveredService   = 200
	diffKeyService         = "service"
	diffKeyServiceFrom     = "from"
	serviceFromList        = "list"
	serviceFromWritten     = "written"
)

// MedicaidBlock is what the Invoice screen reads to show the refusal before
// anyone tries to raise (#3478): whether this Engagement has a Medicaid
// Payer on any date, whether the caller may state an exception, and the
// program's own list of services it does not cover.
type MedicaidBlock struct {
	Blocked     bool     `json:"blocked"`
	Program     string   `json:"program,omitempty"`
	CanOverride bool     `json:"canOverride"`
	NotCovered  []string `json:"notCovered"`
}

// medicaidPayer reports whether the Engagement has a Medicaid Payer on any
// date, and the program that pays. TRICARE and commercial Payers do not
// block: no TRICARE claims exist yet, so nothing says what a Client owes.
func medicaidPayer(ctx context.Context, tx *sql.Tx, engagementID string) (program payerrates.Payer, blocked bool, err error) {
	var jurisdiction sql.NullString
	err = tx.QueryRowContext(ctx,
		`SELECT jurisdiction FROM payer_periods
		 WHERE engagement_id = $1 AND kind IN ('medicaid_ffs', 'medicaid_managed_care')
		 ORDER BY effective_from DESC LIMIT 1`, engagementID).Scan(&jurisdiction)
	if errors.Is(err, sql.ErrNoRows) {
		return payerrates.Payer{}, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return payerrates.Payer{}, false, fmt.Errorf("payments: read medicaid payer: %w", err)
	}
	program, _ = payerrates.Must().Medicaid(jurisdiction.String)
	return program, true, nil
}

// HasMedicaidPayer reports whether the Engagement has a Medicaid Payer on
// any date, the test an Invoice is refused by.
func HasMedicaidPayer(ctx context.Context, tx *sql.Tx, engagementID string) (bool, error) {
	_, blocked, err := medicaidPayer(ctx, tx, engagementID)
	return blocked, err
}

// GetMedicaidBlockHandler answers MedicaidBlock for :engagementId.
func GetMedicaidBlockHandler() apierr.Endpoint[MedicaidBlock] {
	return staffauth.HandlerOf(func(w apierr.Reply[MedicaidBlock], r *http.Request, c staffauth.Call) {
		program, blocked, err := medicaidPayer(r.Context(), c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		out := MedicaidBlock{Blocked: blocked, Program: program.Name, NotCovered: []string{}}
		if blocked {
			out.CanOverride = staffauth.HoldsAny(c.Reader, staffauth.OwnerAndAdmin)
			out.NotCovered = append(out.NotCovered, program.NotCovered...)
		}
		w.JSON(http.StatusOK, out)
	}, staffauth.Engagement())
}

// medicaidStatement is an Owner's or an Admin's statement that an Invoice is for a service
// the program does not cover, once the request has passed the block.
type medicaidStatement struct {
	service string
	from    string
}

// applyMedicaidBlock is the Invoice refusal order's Medicaid step (#3478):
// after the body is read, before the amount is. It returns the
// caller's statement when there is one and false when it wrote a refusal.
func applyMedicaidBlock(w http.ResponseWriter, r *http.Request, c staffauth.Call, req CreateInvoiceRequest) (statement *medicaidStatement, ok bool) {
	program, blocked, err := medicaidPayer(r.Context(), c.Tx, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, false
	}
	if !blocked {
		return nil, true
	}
	service := ""
	if req.NotCoveredService != nil {
		service = strings.TrimSpace(*req.NotCoveredService)
	}
	if service == "" {
		apierr.Write(w, http.StatusConflict, apierr.CodeMedicaidInvoiceRefused, MsgMedicaidInvoiceRefused, nil)
		return nil, false
	}
	if !staffauth.HoldsAny(c.Reader, staffauth.OwnerAndAdmin) {
		apierr.WriteError(w, MsgMedicaidOverrideRefused, http.StatusForbidden)
		return nil, false
	}
	if utf8.RuneCountInString(service) > maxNotCoveredService {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldNotCoveredService, MsgMedicaidServiceTooLong)
		return nil, false
	}
	from := serviceFromWritten
	for _, listed := range program.NotCovered {
		if strings.EqualFold(listed, service) {
			service, from = listed, serviceFromList
			break
		}
	}
	return &medicaidStatement{service: service, from: from}, true
}

// recordMedicaidOverride writes the caller's statement as an Activity entry
// on the Engagement and returns its id for the Invoice to reference.
func recordMedicaidOverride(ctx context.Context, c staffauth.Call, s medicaidStatement) (string, error) {
	id := uuid.NewString()
	if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID),
		activity.ActionInvoiceMedicaidOverride, map[string]string{diffKeyService: s.service, diffKeyServiceFrom: s.from},
		activity.WithID(id)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("payments: record medicaid override: %w", err)
	}
	return id, nil
}
