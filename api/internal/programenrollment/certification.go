package programenrollment

import (
	"context"
	"fmt"
	"net/http"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

const (
	paramSignedOn = "signedOn"

	msgCertRefused    = "The date could not be saved"
	msgSignedRequired = "Enter the date signed"
	msgSignedInFuture = "Enter a date that has already passed"
	// MsgNoGroup refuses a group's statement at a Practice that does not bill
	// as a group a program that asks for one.
	MsgNoGroup = "Only a Practice that bills as a group has a group's Certification Statement"
)

// CertificationRequest is the body that adds a Certification Statement by the
// date it was signed.
type CertificationRequest struct {
	SignedOn string `json:"signedOn"`
}

type certificationDiff struct {
	SignedOn string `json:"signedOn"`
}

// holder is who a statement on file belongs to: a doula's Membership, or a
// group's NPI.
type holder struct {
	membershipID, groupNPI string
	kind                   string
	subjectID              string
	added, removed         string
}

func ofDoula(m member, staffID string) holder {
	return holder{membershipID: m.membershipID, kind: activity.SubjectMembership, subjectID: staffID,
		added: string(activity.ActionCertificationStatementRecorded), removed: string(activity.ActionCertificationStatementRemoved)}
}

func ofGroup(practiceID, npi string) holder {
	return holder{groupNPI: npi, kind: activity.SubjectPractice, subjectID: practiceID,
		added: string(activity.ActionGroupCertificationStatementRecorded), removed: string(activity.ActionGroupCertificationStatementRemoved)}
}

func (h holder) add(ctx context.Context, c staffauth.Call, signedOn string) error {
	return h.write(ctx, c, h.added, signedOn,
		`INSERT INTO certification_statements (practice_id, membership_id, group_npi, signed_on, recorded_at)
		 VALUES ($1, NULLIF($2, '')::uuid, NULLIF($3, ''), $4, $5) ON CONFLICT DO NOTHING`, clock.Now(ctx))
}

func (h holder) remove(ctx context.Context, c staffauth.Call, signedOn string) error {
	return h.write(ctx, c, h.removed, signedOn,
		`DELETE FROM certification_statements
		  WHERE practice_id = $1 AND signed_on = $4
		    AND membership_id IS NOT DISTINCT FROM NULLIF($2, '')::uuid AND group_npi IS NOT DISTINCT FROM NULLIF($3, '')`)
}

func (h holder) write(ctx context.Context, c staffauth.Call, action, signedOn, query string, more ...any) error {
	res, err := c.Tx.ExecContext(ctx, query, append([]any{c.PracticeID, h.membershipID, h.groupNPI, signedOn}, more...)...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("programenrollment: %s: %w", action, err)
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return err //nolint:wrapcheck // nil unless the driver cannot count rows, which pgx always can
	}
	return recordAct(ctx, c.Tx, c.PracticeID, c.StaffID, h.kind, h.subjectID, action, certificationDiff{SignedOn: signedOn})
}

// PutCertificationHandler adds the date a doula signed New York's
// Certification Statement and keeps the earlier ones, which cover the care
// given in their own year (#4000). The doula herself, an Owner or an Admin.
func PutCertificationHandler() apierr.Endpoint[Record] {
	return staffauth.HandlerOf(func(w apierr.Reply[Record], r *http.Request, c staffauth.Call) {
		if !authorize(w, c) {
			return
		}
		if signedOn, ok := decodeSignedOn(w, r, c); ok {
			writeDoulas(w, r, c, signedOn, holder.add)
		}
	}, staffauth.PathID("Staff member", "staffId"))
}

// DeleteCertificationHandler takes one of a doula's dates off the file. The
// doula herself, an Owner or an Admin.
func DeleteCertificationHandler() apierr.Endpoint[Record] {
	return staffauth.HandlerOf(func(w apierr.Reply[Record], r *http.Request, c staffauth.Call) {
		if authorize(w, c) {
			writeDoulas(w, r, c, c.ID(paramSignedOn), holder.remove)
		}
	}, staffauth.PathID("Staff member", "staffId"), signedOnPath())
}

// PutGroupCertificationHandler adds the date the Practice's group signed its
// own Certification Statement (#3999), for the billing NPI on file. Owner and
// Admin, declared at the mount.
func PutGroupCertificationHandler() apierr.Endpoint[Grid] {
	return staffauth.HandlerOf(func(w apierr.Reply[Grid], r *http.Request, c staffauth.Call) {
		if signedOn, ok := decodeSignedOn(w, r, c); ok {
			writeGroups(w, r, c, signedOn, holder.add)
		}
	})
}

// DeleteGroupCertificationHandler takes one of the group's dates off the file.
// Owner and Admin, declared at the mount.
func DeleteGroupCertificationHandler() apierr.Endpoint[Grid] {
	return staffauth.HandlerOf(func(w apierr.Reply[Grid], r *http.Request, c staffauth.Call) {
		writeGroups(w, r, c, c.ID(paramSignedOn), holder.remove)
	}, signedOnPath())
}

func signedOnPath() staffauth.Option {
	return staffauth.PathValue(paramSignedOn, func(s string) bool { _, ok := parseDate(s); return ok }, func(string) string { return msgDateInvalid })
}

type change func(holder, context.Context, staffauth.Call, string) error

func writeDoulas(w apierr.Reply[Record], r *http.Request, c staffauth.Call, signedOn string, write change) {
	ctx, staffID := r.Context(), c.ID("staffId")
	m, ok, err := findMember(ctx, c.Tx, c.PracticeID, staffID)
	if err == nil && !ok {
		apierr.WriteError(w, msgNoMembership, http.StatusNotFound)
		return
	}
	if err == nil {
		err = write(ofDoula(m, staffID), ctx, c, signedOn)
	}
	if err == nil {
		m, _, err = findMember(ctx, c.Tx, c.PracticeID, staffID)
	}
	var rec Record
	if err == nil {
		rec, err = record(ctx, c.Tx, payerrates.Must(), c.PracticeID, staffID, m)
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		fail(w)
		return
	}
	w.JSON(http.StatusOK, rec)
}

func writeGroups(w apierr.Reply[Grid], r *http.Request, c staffauth.Call, signedOn string, write change) {
	ctx := r.Context()
	biller, _, err := billerAndStatements(ctx, c.Tx, c.PracticeID)
	if err == nil && !asksGroupStatement(payerrates.Must(), biller) {
		apierr.WriteError(w, MsgNoGroup, http.StatusConflict)
		return
	}
	if err == nil {
		err = write(ofGroup(c.PracticeID, biller.NPI), ctx, c, signedOn)
	}
	var grid Grid
	if err == nil {
		grid, err = BuildGrid(ctx, c.Tx, c.PracticeID)
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		fail(w)
		return
	}
	w.JSON(http.StatusOK, grid)
}

func decodeSignedOn(w http.ResponseWriter, r *http.Request, c staffauth.Call) (string, bool) {
	var req CertificationRequest
	if !apierr.DecodeJSON(w, r, &req) {
		return "", false
	}
	signedOn := strings.TrimSpace(req.SignedOn)
	msg := ""
	if signedOn == "" {
		msg = msgSignedRequired
	} else if _, ok := parseDate(signedOn); !ok {
		msg = msgDateInvalid
	} else {
		now, err := today(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			fail(w)
			return "", false
		}
		if signedOn > now {
			msg = msgSignedInFuture
		}
	}
	if msg != "" {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgCertRefused, map[string]string{paramSignedOn: msg})
		return "", false
	}
	return signedOn, true
}
