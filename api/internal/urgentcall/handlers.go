// Package urgentcall owns the phone number a Practice gives its Clients for
// anything urgent, and the Practice's own short line on when to call it
// (#3933).
package urgentcall

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/contact"
	"doula-cloud/api/internal/staffauth"
)

const actionChanged = string(activity.ActionPracticeUrgentCallsChanged)

const (
	fieldPhone = "phone"
	fieldLine  = "line"
)

// MaxLineRunes is the longest line that stays a glance, about three lines of
// text, on a 320px screen.
const MaxLineRunes = 80

// The refusals a write owns.
const (
	MsgPhoneMissing = "Enter a phone number, or clear both boxes"
	MsgLineMissing  = "Enter when to call this number"
	MsgLineTooLong  = "Use 80 characters or fewer"
)

// Details is the number and the line. Both are set, or both are empty.
type Details struct {
	Phone string `json:"phone"`
	Line  string `json:"line"`
}

// Response is the setting and who last changed it. LastChanged is absent
// while nobody has.
type Response struct {
	Details
	LastChanged *activitypage.Stamp `json:"lastChanged,omitzero"`
}

type changeDiff struct {
	PhoneBefore string `json:"phoneBefore"`
	PhoneAfter  string `json:"phoneAfter"`
	LineBefore  string `json:"lineBefore"`
	LineAfter   string `json:"lineAfter"`
}

// normalize puts the number in E.164 and the line on one line of text. It
// returns the refusal's Details when either is invalid.
func (d *Details) normalize() map[string]string {
	d.Phone = strings.TrimSpace(d.Phone)
	d.Line = strings.Join(strings.Fields(d.Line), " ")
	refusal := map[string]string{}
	switch {
	case d.Phone == "" && d.Line != "":
		refusal[fieldPhone] = MsgPhoneMissing
	case d.Phone != "" && !contact.Phone(d.Phone):
		refusal[fieldPhone] = client.MsgPhoneMalformed
	}
	switch {
	case d.Line == "" && d.Phone != "":
		refusal[fieldLine] = MsgLineMissing
	case utf8.RuneCountInString(d.Line) > MaxLineRunes:
		refusal[fieldLine] = MsgLineTooLong
	}
	d.Phone = contact.NormalizePhone(d.Phone)
	return refusal
}

func read(ctx context.Context, tx *sql.Tx, practiceID string) (Details, error) {
	var d Details
	if err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(urgent_call_phone, ''), COALESCE(urgent_call_line, '') FROM practices WHERE id = $1`,
		practiceID,
	).Scan(&d.Phone, &d.Line); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Details{}, fmt.Errorf("urgentcall: read: %w", err)
	}
	return d, nil
}

func write(ctx context.Context, tx *sql.Tx, practiceID, actorStaffID string, before, after Details) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE practices SET urgent_call_phone = NULLIF($1, ''), urgent_call_line = NULLIF($2, '') WHERE id = $3`,
		after.Phone, after.Line, practiceID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("urgentcall: write: %w", err)
	}
	if err := activity.RecordPracticeChange(ctx, tx, practiceID, actorStaffID, actionChanged, changeDiff{
		PhoneBefore: before.Phone, PhoneAfter: after.Phone, LineBefore: before.Line, LineAfter: after.Line,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("urgentcall: record change: %w", err)
	}
	return nil
}

func respond(w apierr.Reply[Response], r *http.Request, c staffauth.Call, d Details) {
	changed, err := activitypage.Latest(r.Context(), c.Tx, activitypage.LatestQuery{
		PracticeID: c.PracticeID, SubjectKind: activity.SubjectPractice, SubjectID: c.PracticeID, Action: actionChanged,
	})
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(http.StatusOK, Response{Details: d, LastChanged: changed})
}

// GetHandler reads the Practice's number for urgent calls. Owner and Admin
// only, declared at the mount.
//
// Must be mounted behind staffauth.Middleware.
func GetHandler() apierr.Endpoint[Response] {
	return staffauth.HandlerOf(func(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
		d, err := read(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		respond(w, r, c, d)
	})
}

// PutHandler states the number and the line together, or clears both.
// Owner and Admin only, declared at the mount. Idempotent by construction:
// a retry with the same body writes nothing and records nothing new.
//
// Must be mounted behind staffauth.Middleware.
func PutHandler() apierr.Endpoint[Response] {
	return staffauth.HandlerOf(func(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
		var after Details
		if !apierr.DecodeJSON(w, r, &after) {
			return
		}
		if refusal := after.normalize(); len(refusal) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
				"The number for urgent calls could not be saved", refusal)
			return
		}
		before, err := read(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if before != after {
			if err := write(r.Context(), c.Tx, c.PracticeID, c.StaffID, before, after); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		respond(w, r, c, after)
	})
}
