package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// The refusals a correction or a void gives.
const (
	MsgCannotCorrect    = "Only a Claim the payer has paid, or paid in part, can be corrected and sent again"
	MsgNoPayerNumber    = "The payer has not given this Claim a number yet. Check status first"
	MsgCannotVoid       = "Only a Claim the payer holds, and has given a number, can be withdrawn"
	MsgNotACorrection   = "Only a correction you have opened can be changed"
	MsgVoidReason       = "Say why you are withdrawing this Claim"
	MsgVoidReasonLong   = "Keep the reason to 500 characters or fewer"
	MsgUnitsRange       = "Units must be a whole number from 1 to 99"
	MsgPlaceNotAllowed  = "Choose a place of service from the list"
	MsgDiagnosisAllowed = "Choose Z32.2 or Z32.3"
	MsgModifierShape    = "Each modifier is two letters or digits, and a line takes four at most"
	maxReasonLength     = 500
	labelCannotSend     = "Can't be sent again"
	diffVersion         = "version"
	diffFrom            = "from"
	maxUnits            = 99
	maxModifiers        = 4
)

// NamedField is the field of a line a payer's words point at.
type NamedField string

// The fields a payer's words can name.
const (
	fieldCode        NamedField = "code"
	fieldClient      NamedField = "client"
	fieldPlace       NamedField = "placeOfService"
	fieldUnits       NamedField = "units"
	fieldDiagnosis   NamedField = "diagnosis"
	fieldRendering   NamedField = "rendering"
	fieldServiceDate NamedField = "serviceDate"
)

var modifierShape = regexp.MustCompile(`^[A-Z0-9]{2}$`)

// PlacesOfService are the places a correction may name: the places a doula's
// care happens, by CMS place of service code.
var PlacesOfService = []string{"11", "12", "21", "22", "25"}

// Correction is what a draft correction shows: the version it replaces, and
// the field of its lines the payer named, in the payer's own words.
type Correction struct {
	OfVersion int `json:"ofVersion"`
	// NamedField is one of code, units, placeOfService, diagnosis, rendering,
	// serviceDate or client, absent where the payer's words name none.
	NamedField   NamedField `json:"namedField,omitempty"`
	NamedBecause string     `json:"namedBecause,omitempty"`
}

// payerClaimNumber is the payer's newest number for the Claim: the one that came back
// for the newest version that has one, by payment or accepted acknowledgment. A replacement
// the payer adjudicated carries a number of its own, so the newest is the one
// a later correction or void names.
func payerClaimNumber(ctx context.Context, tx *sql.Tx, claimID string) (string, bool, error) {
	var number string
	err := tx.QueryRowContext(ctx,
		`SELECT number FROM (
		   SELECT p.payer_claim_number AS number, v.version, p.received_at AS at, p.id::text AS id
		     FROM claim_payments p JOIN claim_versions v ON v.id = p.version_id WHERE p.claim_id = $1
		   UNION ALL
		   SELECT a.payer_claim_number, v.version, a.received_at, a.id::text
		     FROM claim_acknowledgments a JOIN claim_versions v ON v.id = a.version_id WHERE a.claim_id = $1 AND a.accepted
		 ) n WHERE COALESCE(number, '') <> '' ORDER BY version DESC, at DESC, id DESC LIMIT 1`, claimID).Scan(&number)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return number, err == nil, wrap(err)
}

// correctionsSpent counts the corrections of a Claim the clearinghouse took.
// A correction filed again after a refusal keeps its number and counts once,
// and a draft never counts, so dropping one gives the try back.
func correctionsSpent(ctx context.Context, tx *sql.Tx, claimID string) (int, error) {
	var spent int
	err := tx.QueryRowContext(ctx,
		`SELECT count(DISTINCT v.patient_control_number)::int FROM claim_versions v
		  WHERE v.claim_id = $1 AND v.frequency_code = $2 AND v.status = 'frozen'
		    AND EXISTS (SELECT 1 FROM claim_submissions s WHERE s.version_id = v.id AND s.outcome = $3)`,
		claimID, FrequencyCorrection, outcomeAccepted).Scan(&spent)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return spent, wrap(err)
}

func deriveCorrectionDraft(ctx context.Context, tx *sql.Tx, in statusInput, st Standing, filing *payerrates.Filing, today string) (Standing, error) {
	var paidOn string
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(p.paid_on, p.received_at::date)::text FROM claim_payments p
		  WHERE p.version_id = (SELECT corrects_version_id FROM claim_versions WHERE id = $1)
		  ORDER BY p.received_at DESC, p.id DESC LIMIT 1`, in.versionID).Scan(&paidOn)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, wrap(err)
	}
	spent, err := correctionsSpent(ctx, tx, in.claimID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, err
	}
	st.State, st.Label = StateNotSent, "Not sent"
	if filing != nil && filing.CorrectionTries > 0 {
		left := max(filing.CorrectionTries-spent, 0)
		st.TriesLeft = &left
	}
	if by, ok := filing.CorrectBy(paidOn); ok {
		st.Deadline = &StatusDeadline{Label: "Correct by", Date: by}
		if by < today {
			return cannotSendCorrection(st, "The time to correct this Claim ended on "+prettyDate(by)+".", filing), nil
		}
	}
	if st.TriesLeft != nil && *st.TriesLeft == 0 {
		return cannotSendCorrection(st, "The payer accepts a set number of corrections of a Claim, and this one has used them.", filing), nil
	}
	st.Action = &StatusAction{Code: ActionSend, Text: "Send the correction"}
	return st, nil
}

func reviewRoute(filing *payerrates.Filing) string {
	if filing == nil || filing.ReviewRoute == "" {
		// coverage:ignore reason: only a payer whose filing window carries no review route reaches this, and the one payer a Claim can reach today names it
		return ""
	}
	return " " + filing.ReviewRoute
}

func cannotSendCorrection(st Standing, why string, filing *payerrates.Filing) Standing {
	st.State, st.Label, st.Reason = StateCannotSend, labelCannotSend, why+reviewRoute(filing)
	st.Action, st.Deadline = nil, nil
	return st
}

func loadCorrection(ctx context.Context, tx *sql.Tx, versionID string) (*Correction, error) {
	var corrected string
	var out Correction
	if err := tx.QueryRowContext(ctx,
		`SELECT o.id, o.version FROM claim_versions v JOIN claim_versions o ON o.id = v.corrects_version_id WHERE v.id = $1`,
		versionID).Scan(&corrected, &out.OfVersion); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	got, err := loadReturned(ctx, tx, corrected)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	out.NamedField = namedField(got)
	out.NamedBecause = reasonFor(payerrates.Must(), got)
	return &out, nil
}

var carcFields = map[string]NamedField{
	"4": fieldCode, "5": fieldPlace, "11": fieldDiagnosis, "146": fieldDiagnosis, "181": fieldCode, "182": fieldCode,
	"31": fieldClient, "150": fieldUnits, "151": fieldUnits, "208": fieldRendering,
}

var wordFields = []struct {
	word  string
	field NamedField
}{
	{"member id", fieldClient}, {"subscriber id", fieldClient}, {"insured id", fieldClient}, {"date of birth", fieldClient}, {"birth date", fieldClient},
	{"place of service", fieldPlace}, {"diagnosis", fieldDiagnosis}, {"modifier", fieldCode}, {"procedure", fieldCode}, {"hcpcs", fieldCode},
	{string(fieldUnits), fieldUnits}, {"npi", fieldRendering}, {"rendering", fieldRendering}, {"date of service", fieldServiceDate}, {"service date", fieldServiceDate},
}

// namedField is the field of a line a payer's own words point at: its
// adjustment code first, then the words it wrote. It is empty when neither
// names one, and then the screen shows the payer's reason alone.
func namedField(r returned) NamedField {
	for _, a := range r.adjustments {
		if field, ok := carcFields[a.Code]; ok {
			return field
		}
	}
	spoken := []string{payerWords(r.ackMessages)}
	for _, a := range r.adjustments {
		spoken = append(spoken, a.Description)
	}
	words := strings.ToLower(strings.Join(spoken, " "))
	for _, w := range wordFields {
		if strings.Contains(words, w.word) {
			return w.field
		}
	}
	return ""
}

// CorrectHandler opens the frozen newest version of a Claim the payer has
// paid, or paid in part, as a draft correction (frequency code 7): its lines
// copied, a patient control number of its own, and the payer's claim number
// for the Claim being replaced. It is the person's act and sends nothing; she
// changes what the payer named, then sends it the way she sends any draft. A
// repeat finds the draft already made.
// jscpd:ignore-start -- the claim write handlers share one preamble (role, lock, load) that each declares, as send.go and refile.go do
func CorrectHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		if refuseRole(w, c.Reader) {
			return
		}
		if !lockClaim(ctx, w, c) {
			// coverage:ignore reason: lockClaim has written the failure; a failed lock query is not exercised by unit tests
			return
		}
		view, ok := loadForSend(ctx, w, c)
		if !ok || !agreementHolds(ctx, w, c) {
			return
		}
		if view.Status == StatusDraft && view.FrequencyCode == FrequencyCorrection {
			writeView(w, r, c)
			return
		}
		if view.ClaimStatus.Action == nil || view.ClaimStatus.Action.Code != ActionCorrect {
			refuse(w, MsgCannotCorrect)
			return
		}
		number, found, err := payerClaimNumber(ctx, c.Tx, view.ClaimID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if !found {
			refuse(w, MsgNoPayerNumber)
			return
		}
		versionID, ok := insertResubmission(ctx, w, c, view, FrequencyCorrection, number)
		if !ok {
			// coverage:ignore reason: insertResubmission has written the failure; a failed insert is not exercised by unit tests
			return
		}
		if err := engagement.RecordSealedFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimCorrected,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: versionID, diffVersion: view.Version + 1, diffFrom: view.VersionID}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("engagement not found"), staffauth.PathID("claim", "claimId"))
}

// jscpd:ignore-end

// insertResubmission makes the next version of a Claim as a draft with the
// lines of the version it replaces, under a patient control number of its own.
func insertResubmission(ctx context.Context, w http.ResponseWriter, c staffauth.Call, view View, frequency, payerNumber string) (string, bool) {
	pcn, err := newPCN()
	if err != nil {
		// coverage:ignore reason: crypto/rand does not fail on a working system
		internalError(w)
		return "", false
	}
	var versionID string
	if err := c.Tx.QueryRowContext(ctx,
		`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, created_by, created_at,
		                             corrects_version_id, payer_claim_number)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
		c.PracticeID, view.ClaimID, view.Version+1, frequency, pcn, c.StaffID, clock.Now(ctx), view.VersionID, payerNumber).Scan(&versionID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return "", false
	}
	if _, err := c.Tx.ExecContext(ctx, refileLines, view.VersionID, versionID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return "", false
	}
	return versionID, true
}

// VoidRequest is the reason a person withdraws a Claim.
type VoidRequest struct {
	Reason string `json:"reason"`
}

// VoidHandler withdraws a Claim the payer holds, as a new version (frequency
// code 8) that is frozen and queued at once: nothing is left to change, and
// the person has said why. The Visits are freed when the clearinghouse takes
// the withdrawal, so a Claim the payer still holds never frees them.
// jscpd:ignore-start -- the claim write handlers share one preamble (role, lock, load) that each declares, as send.go and refile.go do
func VoidHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		if refuseRole(w, c.Reader) {
			return
		}
		var req VoidRequest
		if !apierr.DecodeJSON(w, r, &req) {
			// coverage:ignore reason: DecodeJSON has written the refusal; its own tests cover every bad body
			return
		}
		reason := strings.TrimSpace(req.Reason)
		switch {
		case reason == "":
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "reason", MsgVoidReason)
			return
		case utf8.RuneCountInString(reason) > maxReasonLength:
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "reason", MsgVoidReasonLong)
			return
		}
		if !lockClaim(ctx, w, c) {
			// coverage:ignore reason: lockClaim has written the failure; a failed lock query is not exercised by unit tests
			return
		}
		view, ok := loadForSend(ctx, w, c)
		if !ok || !agreementHolds(ctx, w, c) {
			return
		}
		if view.FrequencyCode == FrequencyVoid {
			writeView(w, r, c)
			return
		}
		number, found, err := payerClaimNumber(ctx, c.Tx, view.ClaimID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if !view.ClaimStatus.CanVoid || !found {
			refuse(w, MsgCannotVoid)
			return
		}
		if !statementHolds(ctx, w, c, view) {
			return
		}
		versionID, ok := insertResubmission(ctx, w, c, view, FrequencyVoid, number)
		if !ok {
			// coverage:ignore reason: insertResubmission has written the failure; a failed insert is not exercised by unit tests
			return
		}
		if err := engagement.RecordSealedFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimVoided,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: versionID, diffVersion: view.Version + 1, diffFrom: view.VersionID, "reason": reason}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		withdrawn, err := loadView(ctx, c.Tx, c.PracticeID, view.ClaimID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		sendWithdrawal(ctx, w, r, c, withdrawn)
	}, staffauth.EngagementReach("engagement not found"), staffauth.PathID("claim", "claimId"))
}

// jscpd:ignore-end

// sendWithdrawal freezes a void version and queues it. Its callers have checked
// the Certification Statement, without which the payer's system takes no
// transaction at all. A withdrawal clears no other check a Claim does: it takes
// nothing from the payer, so a lapsed enrollment or a changed Payer does not
// hold it back.
func sendWithdrawal(ctx context.Context, w apierr.Reply[View], r *http.Request, c staffauth.Call, view View) {
	if err := freeze(ctx, c, view); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	if err := queueSubmission(ctx, c, view, nil); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	writeView(w, r, c)
}

// LineEdit is the change a person makes to one line of a correction. Only what
// she names changes.
type LineEdit struct {
	Units          *int      `json:"units"`
	PlaceOfService *string   `json:"placeOfService"`
	DiagnosisCode  *string   `json:"diagnosisCode"`
	Modifiers      *[]string `json:"modifiers"`
}

type lineChange struct{ field, from, to string }

// EditLineHandler changes one line of a draft correction. The procedure code
// stays what the rates file gives the service, and the Visit's duration, the
// Doula's NPI and the Client's member ID are fixed where they live: the send
// freezes what they hold then. Each change is an Activity entry with what the
// line held and what it holds now.
// jscpd:ignore-start -- the claim write handlers share one preamble (role, lock, load) that each declares, as send.go and refile.go do
func EditLineHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		if refuseRole(w, c.Reader) {
			return
		}
		var req LineEdit
		if !apierr.DecodeJSON(w, r, &req) {
			// coverage:ignore reason: DecodeJSON has written the refusal; its own tests cover every bad body
			return
		}
		if !validLineEdit(w, req) {
			return
		}
		view, line, ok := lockedLine(ctx, w, c)
		if !ok {
			return
		}
		if view.Status != StatusDraft || view.FrequencyCode != FrequencyCorrection {
			refuse(w, MsgNotACorrection)
			return
		}
		next, changes := applyLineEdit(line, req)
		if len(changes) > 0 {
			if !saveLine(ctx, w, c, view, line, next, changes) {
				// coverage:ignore reason: saveLine has written the failure; a failed update is not exercised by unit tests
				return
			}
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("engagement not found"), staffauth.PathID("claim", "claimId"), staffauth.PathID("line", "lineId"))
}

// jscpd:ignore-end

// lockedLine locks a Claim and finds the line the route names on its newest
// version, writing the refusal itself.
func lockedLine(ctx context.Context, w http.ResponseWriter, c staffauth.Call) (View, Line, bool) {
	if !lockClaim(ctx, w, c) {
		// coverage:ignore reason: lockClaim has written the failure; a failed lock query is not exercised by unit tests
		return View{}, Line{}, false
	}
	view, ok := loadForSend(ctx, w, c)
	if !ok {
		return View{}, Line{}, false
	}
	at := slices.IndexFunc(view.Lines, func(l Line) bool { return l.LineID == c.ID("lineId") })
	if at < 0 {
		apierr.WriteError(w, MsgClaimNotFound, http.StatusNotFound)
		return View{}, Line{}, false
	}
	return view, view.Lines[at], true
}

func validLineEdit(w http.ResponseWriter, req LineEdit) bool {
	bad := func(field, message string) bool {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, field, message)
		return false
	}
	switch {
	case req.Units != nil && (*req.Units < 1 || *req.Units > maxUnits):
		return bad(string(fieldUnits), MsgUnitsRange)
	case req.PlaceOfService != nil && !slices.Contains(PlacesOfService, *req.PlaceOfService):
		return bad(string(fieldPlace), MsgPlaceNotAllowed)
	case req.DiagnosisCode != nil && *req.DiagnosisCode != diagnosisPrenatal && *req.DiagnosisCode != diagnosisPostpartum:
		return bad("diagnosisCode", MsgDiagnosisAllowed)
	case req.Modifiers != nil && len(*req.Modifiers) > maxModifiers:
		return bad("modifiers", MsgModifierShape)
	}
	if req.Modifiers != nil {
		for _, m := range *req.Modifiers {
			if !modifierShape.MatchString(strings.ToUpper(m)) {
				return bad("modifiers", MsgModifierShape)
			}
		}
	}
	return true
}

func applyLineEdit(line Line, req LineEdit) (Line, []lineChange) {
	var changes []lineChange
	next := line
	if req.Units != nil && *req.Units != line.Units {
		next.Units = *req.Units
		changes = append(changes, lineChange{string(fieldUnits), strconv.Itoa(line.Units), strconv.Itoa(*req.Units)})
		if line.RateCents != nil {
			expected := *line.RateCents * *req.Units
			next.ExpectedCents = &expected
		}
	}
	if req.PlaceOfService != nil && *req.PlaceOfService != line.PlaceOfService {
		next.PlaceOfService = *req.PlaceOfService
		changes = append(changes, lineChange{string(fieldPlace), line.PlaceOfService, *req.PlaceOfService})
	}
	if req.DiagnosisCode != nil && *req.DiagnosisCode != line.DiagnosisCode {
		next.DiagnosisCode = *req.DiagnosisCode
		changes = append(changes, lineChange{"diagnosisCode", line.DiagnosisCode, *req.DiagnosisCode})
	}
	if req.Modifiers != nil {
		upper := make([]string, len(*req.Modifiers))
		for i, m := range *req.Modifiers {
			upper[i] = strings.ToUpper(m)
		}
		if !slices.Equal(upper, line.Modifiers) {
			next.Modifiers = upper
			changes = append(changes, lineChange{"modifiers", strings.Join(line.Modifiers, " "), strings.Join(upper, " ")})
		}
	}
	return next, changes
}

func saveLine(ctx context.Context, w http.ResponseWriter, c staffauth.Call, view View, line, next Line, changes []lineChange) bool {
	modifiers, err := json.Marshal(next.Modifiers)
	if err != nil {
		// coverage:ignore reason: a slice of strings always marshals
		internalError(w)
		return false
	}
	if _, err := c.Tx.ExecContext(ctx,
		`UPDATE claim_lines SET units = $1, place_of_service = $2, diagnosis_code = $3, modifiers = $4, expected_cents = $5 WHERE id = $6`,
		next.Units, next.PlaceOfService, next.DiagnosisCode, modifiers, next.ExpectedCents, line.LineID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	actor := activity.StaffActor(c.StaffID)
	for _, change := range changes {
		if err := engagement.RecordSealedFact(ctx, c.Tx, c.PracticeID, c.EngagementID, actor, activity.ActionClaimLineChanged,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffLineID: line.LineID, "field": change.field,
				"from": change.from, "to": change.to}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return false
		}
	}
	return true
}

// discardCorrection drops a correction draft that was never sent, which gives
// its try back and leaves the Claim as it stood before.
func discardCorrection(w http.ResponseWriter, r *http.Request, c staffauth.Call, view View) {
	ctx := r.Context()
	if _, err := c.Tx.ExecContext(ctx, `DELETE FROM claim_versions WHERE id = $1 AND status = 'draft'`, view.VersionID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	if err := engagement.RecordSealedFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimCorrectionDiscarded,
		map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, "version": view.Version}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
