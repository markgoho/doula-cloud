package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// The refusals a correction or a void gives.
const (
	MsgCannotCorrect     = "Only a Claim the payer denied, or did not pay in full, can be corrected and sent again"
	MsgNoPayerNumber     = "The payer sent no claim number with its payment, and a correction has to name one"
	MsgCannotVoid        = "Only a Claim the payer has paid, even at $0.00, can be withdrawn"
	MsgNotACorrection    = "Only a correction you have opened can be changed"
	MsgVoidReason        = "Say why you are withdrawing this Claim"
	MsgVoidReasonLong    = "Keep the reason to 500 characters or fewer"
	MsgUnitsRange        = "Units must be a whole number from 1 to 99"
	MsgPlaceNotAllowed   = "Choose a place of service from the list"
	MsgDiagnosisAllowed  = "Choose a diagnosis code from the list"
	MsgModifierShape     = "Each modifier is two letters or digits, and a line takes four at most"
	maxReasonLength      = 500
	labelCannotSend      = "Can't be sent again"
	labelCannotSendYet   = "Can't be sent"
	labelCorrectBy       = "Correct by"
	labelCorrectionEnded = "Time to correct ended"
	labelNotSent         = "Not sent"
	diffVersion          = "version"
	diffFrom             = "from"
	diffFrequency        = "frequencyCode"
	maxUnits             = 99
	maxModifiers         = 4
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

// Correction is what a draft correction shows: the version it replaces, and
// the field of its lines the payer named, in the payer's own words.
type Correction struct {
	OfVersion int `json:"ofVersion"`
	// NamedField is one of code, units, placeOfService, diagnosis, rendering,
	// serviceDate or client, absent where the payer's words name none.
	NamedField   NamedField `json:"namedField,omitempty"`
	NamedBecause string     `json:"namedBecause,omitempty"`
	// PlacesOfService is every place of service code the Payer's file names,
	// the ones a line may be corrected to.
	PlacesOfService []string `json:"placesOfService"`
	// Diagnoses is every diagnosis code the Payer takes, the ones a line may be
	// corrected to.
	Diagnoses []string `json:"diagnoses"`
	// WithdrawForDoula is true where the payer takes another Doula or NPI only
	// on a new Claim, once this one is withdrawn.
	WithdrawForDoula bool `json:"withdrawForDoula,omitzero"`
}

// correctionsSpent counts the corrections of a Claim that went to its payer,
// a denied Claim sent again as an original among them: New York counts the
// resubmissions of a claim it denied, whatever code they carry.
// A correction filed again after a refusal keeps its number and counts once,
// and a draft never counts, so dropping one gives the try back.
func correctionsSpent(ctx context.Context, tx *sql.Tx, claimID string) (int, error) {
	var spent int
	err := tx.QueryRowContext(ctx,
		`SELECT count(DISTINCT v.patient_control_number)::int FROM claim_versions v
		  WHERE v.claim_id = $1 AND v.corrects_version_id IS NOT NULL AND v.frequency_code <> $2 AND v.status = 'frozen'
		    AND `+reachedPayer,
		claimID, FrequencyVoid).Scan(&spent)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return spent, wrap(err)
}

func deriveCorrectionDraft(ctx context.Context, tx *sql.Tx, in statusInput, st Standing, payer payerrates.Payer, today string, decisions []decision) (Standing, error) {
	spent, err := correctionsSpent(ctx, tx, in.claimID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, err
	}
	if payer.Filing != nil && payer.Filing.CorrectionTries > 0 {
		left := max(payer.Filing.CorrectionTries-spent, 0)
		st.TriesLeft = &left
	}
	if st.State == StateCannotSend {
		return st, nil
	}
	if st.TriesLeft != nil && *st.TriesLeft == 0 {
		return cannotSend(st, labelCannotSend, triesSpent(payer), reviewOf(payer, in.lines, today, returned{})), nil
	}
	isStale, err := isAnsweredSince(ctx, tx, payer, in, decisions)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return st, err
	}
	if isStale {
		return cannotSend(st, labelCannotSendYet, MsgAnsweredSinceSent+".", nil), nil
	}
	st.State, st.Label = StateNotSent, labelNotSent
	st.Action = &StatusAction{Code: ActionSend, Text: "Send the correction"}
	return st, nil
}

func loadCorrection(ctx context.Context, tx *sql.Tx, practiceID, versionID string) (*Correction, error) {
	var corrected string
	var out Correction
	if err := tx.QueryRowContext(ctx,
		`SELECT o.id, o.version FROM claim_versions v JOIN claim_versions o ON o.id = v.corrects_version_id WHERE v.id = $1`,
		versionID).Scan(&corrected, &out.OfVersion); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	got, err := loadReturned(ctx, tx, practiceID, corrected)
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

// CorrectHandler opens the frozen newest version of a Claim the payer denied,
// or did not pay in full, as a draft correction: its lines copied and a
// patient control number of its own. It replaces the last paid version by the
// payer's number for it (frequency code 7), or goes as the payer takes a
// denied claim when nothing was paid (resendOf). It is the person's act and
// sends nothing; the draft is changed, then sent the way any draft is. A repeat
// finds the draft already made.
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
		if view.Status == StatusDraft && view.isCorrection() {
			writeView(w, r, c)
			return
		}
		if len(view.ClaimStatus.doulaChanges) > 0 {
			refuse(w, view.ClaimStatus.Reason)
			return
		}
		if !view.ClaimStatus.offers(ActionCorrect) {
			refuse(w, MsgCannotCorrect)
			return
		}
		decisions, err := loadDecisions(ctx, c.Tx, view.ClaimID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		payer, _ := payerrates.Must().Payer(view.Lines[0].PayerID)
		next := resendOf(payer, decisions)
		versionID, ok := insertResubmission(ctx, w, c, view, view.VersionID, next.frequency, next.payerNumber)
		if !ok {
			// coverage:ignore reason: insertResubmission has written the failure; a failed insert is not exercised by unit tests
			return
		}
		if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimCorrected,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: versionID, diffVersion: view.newest + 1, diffFrom: view.VersionID, diffFrequency: next.frequency}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("Claim", "claimId"))
}

// jscpd:ignore-end

// insertResubmission makes the next version of a Claim as a draft with the
// lines of the version it repeats, under a patient control number of its own.
func insertResubmission(ctx context.Context, w http.ResponseWriter, c staffauth.Call, view View, repeats, frequency, payerNumber string) (string, bool) {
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
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, '')) RETURNING id`,
		c.PracticeID, view.ClaimID, view.newest+1, frequency, pcn, c.StaffID, clock.Now(ctx), view.VersionID, payerNumber).Scan(&versionID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return "", false
	}
	if _, err := c.Tx.ExecContext(ctx, refileLines, repeats, versionID, frequency == FrequencyVoid); err != nil {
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

// VoidHandler withdraws a Claim the payer has paid, as a new version
// (frequency code 8) that names the last paid one and is frozen and queued at
// once: nothing is left to change, and the person has said why. The Visits are
// freed when the payer accepts the withdrawal.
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
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, diffReason, MsgVoidReason)
			return
		case utf8.RuneCountInString(reason) > maxReasonLength:
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, diffReason, MsgVoidReasonLong)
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
		if view.FrequencyCode == FrequencyVoid && !view.ClaimStatus.CanVoid {
			writeView(w, r, c)
			return
		}
		if !view.ClaimStatus.CanVoid {
			refuse(w, MsgCannotVoid)
			return
		}
		decisions, err := loadDecisions(ctx, c.Tx, view.ClaimID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		paid, _ := lastPaid(decisions)
		if view.Lines, err = loadLines(ctx, c.Tx, paid.versionID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if !statementHolds(ctx, w, c, view, false) {
			return
		}
		versionID, ok := insertResubmission(ctx, w, c, view, paid.versionID, FrequencyVoid, paid.payerNumber)
		if !ok {
			// coverage:ignore reason: insertResubmission has written the failure; a failed insert is not exercised by unit tests
			return
		}
		if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimVoided,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: versionID, diffVersion: view.newest + 1, diffFrom: view.VersionID, diffReason: reason}); err != nil {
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
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("Claim", "claimId"))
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
	if err := queueSubmission(ctx, c, view, nil, nil); err != nil {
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
		if view.Status != StatusDraft || !view.isCorrection() {
			refuse(w, MsgNotACorrection)
			return
		}
		if req.PlaceOfService != nil && !slices.Contains(view.Correction.PlacesOfService, *req.PlaceOfService) {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, string(fieldPlace), MsgPlaceNotAllowed)
			return
		}
		if req.DiagnosisCode != nil && !slices.Contains(view.Correction.Diagnoses, *req.DiagnosisCode) {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "diagnosisCode", MsgDiagnosisAllowed)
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
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("Claim", "claimId"), staffauth.PathID("line", "lineId"))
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
		if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, actor, activity.ActionClaimLineChanged,
			map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, diffLineID: line.LineID, diffField: change.field,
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
	if err := recordFact(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimCorrectionDiscarded,
		map[string]any{diffClaimID: view.ClaimID, diffVersionID: view.VersionID, "version": view.Version}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
