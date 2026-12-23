package programenrollment

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/npi"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// Field names are the request bodies' own json tags, and so the keys a
// refusal is written under.
const (
	fieldStatus          = "status"
	fieldProviderID      = "providerId"
	fieldEffectiveFrom   = "effectiveFrom"
	fieldRevalidationDue = "revalidationDue"
	fieldGroupNPI        = "groupNpi"
	fieldSignedOn        = "signedOn"
)

const (
	msgOnlyYourOwn      = "Only an Owner, an Admin or that doula can change a Program enrollment"
	msgNoMembership     = "Staff member not found"
	msgUnknownProgram   = "Program not found"
	msgSaveRefused      = "This enrollment could not be saved"
	msgCertRefused      = "The date could not be saved"
	msgStatusInvalid    = "Choose applied, active or ended"
	msgProviderRequired = "Enter your ID with this program"
	msgProviderTooLong  = "Enter an ID of 40 characters or fewer"
	msgStartRequired    = "Enter the date this enrollment took effect"
	msgDateInvalid      = "Enter a date like 2027-01-31"
	msgRevalBeforeStart = "Enter a date after the enrollment took effect"
	msgGroupRequired    = "Enter the NPI of the group you are affiliated with"
	msgGroupInvalid     = "Enter a ten-digit NPI that passes the NPI check"
	msgGroupNotNeeded   = "This program does not ask for a group"
	msgSignedInFuture   = "Enter a date that has already passed"
)

// Record is what one doula's Program enrollments read as: what she can
// enroll with, what she has recorded, and her Certification Statement.
type Record struct {
	StaffID       string        `json:"staffId"`
	Name          string        `json:"name"`
	Programs      []Program     `json:"programs"`
	Enrollments   []Enrollment  `json:"enrollments"`
	Certification Certification `json:"certification"`
	// Biller is who the Practice's Claims name as the billing provider.
	Biller Biller `json:"biller"`
	// NPI is the doula's own, empty before it is entered.
	NPI string `json:"npi"`
	// CertificationRequired is true when a program she can enroll with
	// asks for the Certification Statement (New York fee-for-service).
	CertificationRequired bool `json:"certificationRequired"`
}

// PutRequest is the whole body of a save: it replaces the enrollment.
type PutRequest struct {
	ProviderID      string `json:"providerId"`
	Status          Status `json:"status"`
	EffectiveFrom   string `json:"effectiveFrom"`
	RevalidationDue string `json:"revalidationDue"`
	GroupNPI        string `json:"groupNpi"`
}

// CertificationRequest is the body of a Certification Statement save. An
// empty date clears the one recorded.
type CertificationRequest struct {
	SignedOn string `json:"signedOn"`
}

type enrollmentDiff struct {
	PayerID string   `json:"payerId"`
	Status  Status   `json:"status"`
	Changed []string `json:"changed"`
}

type certificationDiff struct {
	SignedOn string `json:"signedOn"`
}

func fail(w http.ResponseWriter) {
	// coverage:ignore reason: reached only on a DB failure, not exercised by unit tests
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

// authorize lets the doula herself, an Owner or an Admin through, writing
// the 403 itself for anyone else.
func authorize(w http.ResponseWriter, c staffauth.Call) bool {
	if c.ID("staffId") != c.StaffID && !c.Reader.IsOwnerOrAdmin() {
		apierr.Write(w, http.StatusForbidden, apierr.CodeForbidden, msgOnlyYourOwn, nil)
		return false
	}
	return true
}

type member struct {
	membershipID string
	name         string
	signedOn     string
	npi          string
	biller       Biller
}

func findMember(ctx context.Context, tx *sql.Tx, practiceID, staffID string) (member, bool, error) {
	var m member
	err := tx.QueryRowContext(ctx,
		`SELECT pm.id, s.name, COALESCE(to_char(pm.certification_statement_signed_on, 'YYYY-MM-DD'), ''), COALESCE(s.npi, '')
		   FROM practice_memberships pm JOIN staff s ON s.id = pm.staff_id
		  WHERE pm.practice_id = $1 AND pm.staff_id = $2`,
		practiceID, staffID).Scan(&m.membershipID, &m.name, &m.signedOn, &m.npi)
	if errors.Is(err, sql.ErrNoRows) {
		return m, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return m, false, fmt.Errorf("programenrollment: find member: %w", err)
	}
	if m.biller, err = loadBiller(ctx, tx, practiceID, m.npi != ""); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return m, false, err
	}
	return m, true, nil
}

func name(f payerrates.File, id string) string {
	p, _ := f.Payer(id)
	return p.Name
}

func record(ctx context.Context, tx *sql.Tx, f payerrates.File, practiceID, staffID string, m member) (Record, error) {
	list, err := loadEnrollments(ctx, tx, practiceID, staffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Record{}, err
	}
	for i := range list {
		list[i].PayerName = name(f, list[i].PayerID)
	}
	programs := Programs(f)
	return Record{
		StaffID:       staffID,
		Name:          m.name,
		Biller:        m.biller,
		NPI:           m.npi,
		Programs:      programs,
		Enrollments:   list,
		Certification: Certification{SignedOn: m.signedOn, DueOn: DueOn(m.signedOn)},
		CertificationRequired: slices.ContainsFunc(programs, func(p Program) bool {
			payer, _ := f.Payer(p.PayerID)
			return payer.CertificationStatement != nil
		}),
	}, nil
}

// GetHandler answers one doula's Program enrollments. The doula herself, an
// Owner or an Admin; declared AnyStaff at the mount, so the rule is here.
func GetHandler() apierr.Endpoint[Record] {
	return staffauth.HandlerOf(func(w apierr.Reply[Record], r *http.Request, c staffauth.Call) {
		if !authorize(w, c) {
			return
		}
		m, ok, err := findMember(r.Context(), c.Tx, c.PracticeID, c.ID("staffId"))
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			fail(w)
			return
		}
		if !ok {
			apierr.WriteError(w, msgNoMembership, http.StatusNotFound)
			return
		}
		rec, err := record(r.Context(), c.Tx, payerrates.Must(), c.PracticeID, c.ID("staffId"), m)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			fail(w)
			return
		}
		w.JSON(http.StatusOK, rec)
	}, staffauth.PathID("staff", "staffId"))
}

func parseDate(s string) (time.Time, bool) {
	t, err := time.Parse(dateLayout, s)
	return t, err == nil
}

// normalize checks a save against the program's rules and returns the
// refusal's per-field details, nil when it is acceptable. The group is asked for
// only where the Practice bills as one. A group already recorded is kept when
// the Practice bills as an individual, for the day it bills as a group again.
func (req *PutRequest) normalize(needsGroup bool, billsAs BillsAs) map[string]string {
	req.ProviderID = strings.TrimSpace(req.ProviderID)
	req.GroupNPI = strings.NewReplacer(" ", "", "-", "").Replace(strings.TrimSpace(req.GroupNPI))
	req.EffectiveFrom = strings.TrimSpace(req.EffectiveFrom)
	req.RevalidationDue = strings.TrimSpace(req.RevalidationDue)
	details := map[string]string{}
	switch req.Status {
	case StatusApplied, StatusActive, StatusEnded:
	default:
		details[fieldStatus] = msgStatusInvalid
	}
	active := req.Status == StatusActive
	if utf8.RuneCountInString(req.ProviderID) > maxProviderID {
		details[fieldProviderID] = msgProviderTooLong
	} else if active && req.ProviderID == "" {
		details[fieldProviderID] = msgProviderRequired
	}
	start, startOK := parseDate(req.EffectiveFrom)
	switch {
	case req.EffectiveFrom == "" && active:
		details[fieldEffectiveFrom] = msgStartRequired
	case req.EffectiveFrom != "" && !startOK:
		details[fieldEffectiveFrom] = msgDateInvalid
	}
	if req.RevalidationDue != "" {
		due, dueOK := parseDate(req.RevalidationDue)
		switch {
		case !dueOK:
			details[fieldRevalidationDue] = msgDateInvalid
		case startOK && due.Before(start):
			details[fieldRevalidationDue] = msgRevalBeforeStart
		}
	}
	switch {
	case !needsGroup && req.GroupNPI != "":
		details[fieldGroupNPI] = msgGroupNotNeeded
	case needsGroup && billsAs == BillsAsGroup && req.GroupNPI == "" && active:
		details[fieldGroupNPI] = msgGroupRequired
	case req.GroupNPI != "" && !npi.Valid(req.GroupNPI):
		details[fieldGroupNPI] = msgGroupInvalid
	}
	if len(details) == 0 {
		return nil
	}
	return details
}

func changedFields(old *Enrollment, req PutRequest) []string {
	if old == nil {
		return []string{fieldStatus}
	}
	var out []string
	for _, f := range []struct {
		name     string
		was, now string
	}{
		{fieldProviderID, old.ProviderID, req.ProviderID},
		{fieldStatus, string(old.Status), string(req.Status)},
		{fieldEffectiveFrom, old.EffectiveFrom, req.EffectiveFrom},
		{fieldRevalidationDue, old.RevalidationDue, req.RevalidationDue},
		{fieldGroupNPI, old.GroupNPI, req.GroupNPI},
	} {
		if f.was != f.now {
			out = append(out, f.name)
		}
	}
	return out
}

func recordAct(ctx context.Context, tx *sql.Tx, practiceID, actorID, subjectStaffID, action string, diff any) error {
	body, err := json.Marshal(diff)
	if err != nil {
		// coverage:ignore reason: json.Marshal of a struct of strings cannot fail
		return fmt.Errorf("programenrollment: marshal %s diff: %w", action, err)
	}
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectMembership,
		SubjectID:   subjectStaffID,
		Action:      action,
		Diff:        body,
		Actor:       activity.StaffActor(actorID),
		CreatedAt:   clock.Now(ctx),
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("programenrollment: record %s: %w", action, err)
	}
	return nil
}

// PutHandler records one Program enrollment, replacing what was there. The
// doula herself, an Owner or an Admin. Saving what is already stored
// records nothing.
func PutHandler() apierr.Endpoint[Record] {
	return staffauth.HandlerOf(func(w apierr.Reply[Record], r *http.Request, c staffauth.Call) {
		if !authorize(w, c) {
			return
		}
		var req PutRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		ctx, staffID, payerID := r.Context(), c.ID("staffId"), c.ID("payerId")
		f := payerrates.Must()
		p, _ := program(f, payerID)
		m, ok, err := findMember(ctx, c.Tx, c.PracticeID, staffID)
		if err == nil && ok {
			if details := req.normalize(asksGroup(p), m.biller.BillsAs); details != nil {
				apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgSaveRefused, details)
				return
			}
			err = save(ctx, c, m, payerID, req)
		}
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			fail(w)
			return
		}
		if !ok {
			apierr.WriteError(w, msgNoMembership, http.StatusNotFound)
			return
		}
		rec, err := record(ctx, c.Tx, f, c.PracticeID, staffID, m)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			fail(w)
			return
		}
		w.JSON(http.StatusOK, rec)
	}, staffauth.PathID("staff", "staffId"), staffauth.PathValue("payerId", validPayerID, func(string) string { return msgUnknownProgram }))
}

func validPayerID(id string) bool {
	_, ok := program(payerrates.Must(), id)
	return ok
}

func save(ctx context.Context, c staffauth.Call, m member, payerID string, req PutRequest) error {
	list, err := loadEnrollments(ctx, c.Tx, c.PracticeID, c.ID("staffId"))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	var old *Enrollment
	for i := range list {
		if list[i].PayerID == payerID {
			old = &list[i]
		}
	}
	changed := changedFields(old, req)
	if len(changed) == 0 {
		return nil
	}
	if _, err := c.Tx.ExecContext(ctx,
		`INSERT INTO program_enrollments
		        (practice_id, membership_id, payer_id, provider_id, status, effective_from, revalidation_due, group_npi, updated_at)
		 VALUES ($1, $2, $3, $4, $5, NULLIF($6, '')::date, NULLIF($7, '')::date, $8, $9)
		 ON CONFLICT (membership_id, payer_id) DO UPDATE
		    SET provider_id = EXCLUDED.provider_id, status = EXCLUDED.status,
		        effective_from = EXCLUDED.effective_from, revalidation_due = EXCLUDED.revalidation_due,
		        group_npi = EXCLUDED.group_npi, updated_at = EXCLUDED.updated_at`,
		c.PracticeID, m.membershipID, payerID, req.ProviderID, req.Status, req.EffectiveFrom, req.RevalidationDue, req.GroupNPI, clock.Now(ctx),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("programenrollment: save: %w", err)
	}
	return recordAct(ctx, c.Tx, c.PracticeID, c.StaffID, c.ID("staffId"), string(activity.ActionProgramEnrollmentRecorded),
		enrollmentDiff{PayerID: payerID, Status: req.Status, Changed: changed})
}

// PutCertificationHandler records the date a doula signed New York's
// Certification Statement, replacing the one before; an empty date clears
// it. The doula herself, an Owner or an Admin. Saving what is already
// stored records nothing.
func PutCertificationHandler() apierr.Endpoint[Record] {
	return staffauth.HandlerOf(func(w apierr.Reply[Record], r *http.Request, c staffauth.Call) {
		if !authorize(w, c) {
			return
		}
		var req CertificationRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		ctx, staffID := r.Context(), c.ID("staffId")
		req.SignedOn = strings.TrimSpace(req.SignedOn)
		msg, err := certificationRefusal(ctx, c, req.SignedOn)
		if err != nil {
			fail(w)
			return
		}
		if msg != "" {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgCertRefused, map[string]string{fieldSignedOn: msg})
			return
		}
		m, ok, err := findMember(ctx, c.Tx, c.PracticeID, staffID)
		if err == nil && ok && m.signedOn != req.SignedOn {
			err = saveCertification(ctx, c, m, req.SignedOn)
			m.signedOn = req.SignedOn
		}
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			fail(w)
			return
		}
		if !ok {
			apierr.WriteError(w, msgNoMembership, http.StatusNotFound)
			return
		}
		rec, err := record(ctx, c.Tx, payerrates.Must(), c.PracticeID, staffID, m)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			fail(w)
			return
		}
		w.JSON(http.StatusOK, rec)
	}, staffauth.PathID("staff", "staffId"))
}

func certificationRefusal(ctx context.Context, c staffauth.Call, signedOn string) (string, error) {
	if signedOn == "" {
		return "", nil
	}
	if _, ok := parseDate(signedOn); !ok {
		return msgDateInvalid, nil
	}
	now, err := today(ctx, c.Tx, c.PracticeID)
	if err != nil {
		return "", err
	}
	if signedOn > now {
		return msgSignedInFuture, nil
	}
	return "", nil
}

func saveCertification(ctx context.Context, c staffauth.Call, m member, signedOn string) error {
	if _, err := c.Tx.ExecContext(ctx,
		`UPDATE practice_memberships SET certification_statement_signed_on = NULLIF($1, '')::date WHERE id = $2`,
		signedOn, m.membershipID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("programenrollment: save certification: %w", err)
	}
	return recordAct(ctx, c.Tx, c.PracticeID, c.StaffID, c.ID("staffId"), string(activity.ActionCertificationStatementRecorded),
		certificationDiff{SignedOn: signedOn})
}

// Mount registers Program enrollment (#3468). The doula herself, an Owner or
// an Admin reads and writes one doula's; the grid is Owner and Admin.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get("/api/practices/{practiceId}/staff/{staffId}/program-enrollments", staffauth.AnyStaff, GetHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/staff/{staffId}/program-enrollments/{payerId}",
		"full-replace UPSERT of one doula's enrollment with one program; re-sending the same body writes and records nothing",
		false, staffauth.AnyStaff, PutHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/staff/{staffId}/certification-statement",
		"full-replace of one date; re-sending the same date writes and records nothing",
		false, staffauth.AnyStaff, PutCertificationHandler())
	g.Get("/api/practices/{practiceId}/billing-setup/program-enrollments", staffauth.OwnerAndAdmin, GridHandler())
}
