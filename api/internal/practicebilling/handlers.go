// Package practicebilling owns a Practice's billing details (#3390): the
// name, address, phone, EIN and organization NPI a Superbill's provider
// block reads (#3378).
package practicebilling

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/npi"
	"doula-cloud/api/internal/staffauth"
)

const actionChanged = string(activity.ActionPracticeBillingDetailsChanged)

// Field names are Details' own json tags, and so the keys a refusal is
// written under (docs/api-design.md section 7 rule 4).
const (
	fieldBillingName       = "billingName"
	fieldAddressLine1      = "addressLine1"
	fieldAddressLine2      = "addressLine2"
	fieldAddressLocality   = "addressLocality"
	fieldAddressRegion     = "addressRegion"
	fieldAddressPostalCode = "addressPostalCode"
	fieldPhone             = "phone"
	fieldEIN               = "ein"
	fieldNPI               = "npi"
)

const (
	msgEINInvalid = "Enter a nine-digit EIN, like 12-3456789. Never enter a Social Security number"
	msgNPIInvalid = "Enter a ten-digit NPI that passes the NPI check"
)

const einLength = 9

// Details is both the body PutHandler reads and the answer both handlers
// give. Every field is optional; blank is stored as NULL.
type Details struct {
	BillingName       string `json:"billingName"`
	AddressLine1      string `json:"addressLine1"`
	AddressLine2      string `json:"addressLine2"`
	AddressLocality   string `json:"addressLocality"`
	AddressRegion     string `json:"addressRegion"`
	AddressPostalCode string `json:"addressPostalCode"`
	Phone             string `json:"phone"`
	EIN               string `json:"ein"`
	NPI               string `json:"npi"`
}

// changeDiff names the fields that moved and never their values: an EIN
// is a tax identifier, and the entry answers who and when, not what.
type changeDiff struct {
	Changed []string `json:"changed"`
}

type fieldRef struct {
	name string
	val  *string
}

func (d *Details) fields() []fieldRef {
	return []fieldRef{
		{fieldBillingName, &d.BillingName},
		{fieldAddressLine1, &d.AddressLine1},
		{fieldAddressLine2, &d.AddressLine2},
		{fieldAddressLocality, &d.AddressLocality},
		{fieldAddressRegion, &d.AddressRegion},
		{fieldAddressPostalCode, &d.AddressPostalCode},
		{fieldPhone, &d.Phone},
		{fieldEIN, &d.EIN},
		{fieldNPI, &d.NPI},
	}
}

// normalize trims every field and reduces an EIN to its nine digits.
// It returns the refusal's Details when a field is invalid.
func (d *Details) normalize() map[string]string {
	for _, f := range d.fields() {
		*f.val = strings.TrimSpace(*f.val)
	}
	refusal := map[string]string{}
	if d.EIN != "" {
		digits := d.EIN
		if len(digits) == einLength+1 && digits[2] == '-' {
			digits = digits[:2] + digits[3:]
		}
		if len(digits) != einLength || !allDigits(digits) {
			refusal[fieldEIN] = msgEINInvalid
		} else {
			d.EIN = digits
		}
	}
	if d.NPI != "" && !npi.Valid(d.NPI) {
		refusal[fieldNPI] = msgNPIInvalid
	}
	return refusal
}

func allDigits(s string) bool {
	for i := range len(s) {
		if s[i] < '0' || s[i] > '9' {
			return false
		}
	}
	return true
}

const selectDetails = `SELECT COALESCE(billing_name, ''), COALESCE(billing_address_line1, ''),
	COALESCE(billing_address_line2, ''), COALESCE(billing_address_locality, ''),
	COALESCE(billing_address_region, ''), COALESCE(billing_address_postal_code, ''),
	COALESCE(billing_phone, ''), COALESCE(billing_ein, ''), COALESCE(billing_npi, '')
	FROM practices WHERE id = $1`

func read(ctx context.Context, tx *sql.Tx, practiceID string) (Details, error) {
	var d Details
	err := tx.QueryRowContext(ctx, selectDetails, practiceID).Scan(
		&d.BillingName, &d.AddressLine1, &d.AddressLine2, &d.AddressLocality,
		&d.AddressRegion, &d.AddressPostalCode, &d.Phone, &d.EIN, &d.NPI)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Details{}, fmt.Errorf("practicebilling: read: %w", err)
	}
	return d, nil
}

// Read returns the Practice's billing details as stored, for a caller that
// fills a request from them (#3469).
func Read(ctx context.Context, tx *sql.Tx, practiceID string) (Details, error) {
	return read(ctx, tx, practiceID)
}

// GetHandler reads the Practice's billing details. Owner and Admin only,
// declared at the mount.
//
// Must be mounted behind staffauth.Middleware.
func GetHandler() apierr.Endpoint[Details] {
	// jscpd:ignore-start -- the Practice-scoped read handler's shape, as each settings package writes it
	return staffauth.HandlerOf(func(w apierr.Reply[Details], r *http.Request, c staffauth.Call) {
		d, err := read(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, d)
	})
	// jscpd:ignore-end
}

// PutHandler states the Practice's billing details, replacing all nine
// fields. Owner and Admin only, declared at the mount. Idempotent by
// construction: a retry with the same body writes nothing and records
// nothing new.
//
// Must be mounted behind staffauth.Middleware.
func PutHandler() apierr.Endpoint[Details] {
	return staffauth.HandlerOf(func(w apierr.Reply[Details], r *http.Request, c staffauth.Call) {
		var after Details
		if !apierr.DecodeJSON(w, r, &after) {
			return
		}
		if refusal := after.normalize(); len(refusal) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
				"Check the billing details and try again", refusal)
			return
		}

		before, err := read(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if changed := movedFields(&before, &after); len(changed) > 0 {
			if err := write(r.Context(), c.Tx, c.PracticeID, c.StaffID, after, changed); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		w.JSON(http.StatusOK, after)
	})
}

func movedFields(before, after *Details) []string {
	b, a := before.fields(), after.fields()
	var moved []string
	for i := range a {
		if *a[i].val != *b[i].val {
			moved = append(moved, a[i].name)
		}
	}
	return moved
}

func write(ctx context.Context, tx *sql.Tx, practiceID, actorStaffID string, d Details, changed []string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE practices SET
			billing_name = NULLIF($1, ''), billing_address_line1 = NULLIF($2, ''),
			billing_address_line2 = NULLIF($3, ''), billing_address_locality = NULLIF($4, ''),
			billing_address_region = NULLIF($5, ''), billing_address_postal_code = NULLIF($6, ''),
			billing_phone = NULLIF($7, ''), billing_ein = NULLIF($8, ''), billing_npi = NULLIF($9, '')
		 WHERE id = $10`,
		d.BillingName, d.AddressLine1, d.AddressLine2, d.AddressLocality, d.AddressRegion,
		d.AddressPostalCode, d.Phone, d.EIN, d.NPI, practiceID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("practicebilling: write: %w", err)
	}
	if err := activity.RecordPracticeChange(ctx, tx, practiceID, actorStaffID, actionChanged, changeDiff{Changed: changed}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("practicebilling: record change: %w", err)
	}
	return nil
}
