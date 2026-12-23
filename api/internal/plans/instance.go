package plans

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/staffauth"
)

// Answer is one answer, its shape by the field's type: string for
// short_text/long_text/single_select (the chosen option), []any of string for
// multi_select (the chosen options), bool for checkbox. The set is closed
// (bffValues in api/bff_types_test.go gives the generated union). A
// section_header field never has an answer.
type Answer any

// Answers is a Plan Instance's filled-in values, keyed by field id.
type Answers map[string]Answer

// InstanceResponse is the body of the POST/GET/PUT Plan Instance
// responses: the field snapshot the instance was created against, plus
// whatever has been filled in so far.
type InstanceResponse struct {
	EngagementID string  `json:"engagementId"`
	PlanType     string  `json:"planType"`
	Fields       []Field `json:"fields"`
	Answers      Answers `json:"answers"`

	// ClientAcknowledgedAt is when the Client last confirmed she has read
	// this Plan Instance (#301, v1: Birth Plan only -- always nil for a
	// Care Plan, which never reaches a Client-portal write). Nil means
	// never acknowledged, or acknowledged before a Staff edit since
	// cleared it (storeAnswers).
	ClientAcknowledgedAt *time.Time `json:"clientAcknowledgedAt,omitempty"`

	// LastEdited is when an answer of this Plan Instance last changed and
	// who changed it (#2104), read from the care_plan_edited or
	// birth_plan_edited row a save records. Staff reads only,
	// and nil until a save changes an answer: starting a Plan, or a save
	// that changes nothing, records no edit (#2581).
	LastEdited *activitypage.Stamp `json:"lastEdited,omitempty"`

	// Started is when this Plan Instance was started and by whom (#2133),
	// read from the care_plan_started or birth_plan_started row
	// PostInstanceHandler records. Staff reads only. Nil for a Plan
	// started before #2133 recorded the start.
	Started *activitypage.Stamp `json:"started,omitempty"`

	// Masthead names the plan wherever it is printed (#2209): whose it
	// is, whose Practice, and when it last changed. Every Birth Plan
	// response carries it, Staff and Client alike, so the page a read or
	// a save leaves on screen names it the way its PDF does. Absent on a
	// Care Plan, which is never printed for anyone (#306).
	Masthead *Masthead `json:"masthead,omitempty"`
}

// planStamp reads action's newest row on engagementID from the activity
// ledger, on the Staff caller's own Practice-scoped tx.
func planStamp(r *http.Request, tx *sql.Tx, practiceID, engagementID string, action activity.EngagementAction) (*activitypage.Stamp, error) {
	stamp, err := activitypage.Latest(r.Context(), tx, activitypage.LatestQuery{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   engagementID,
		Action:      string(action),
	})
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, fmt.Errorf("plans: read %s: %w", action, err)
	}
	return stamp, nil
}

// withTrail fills out's audit stamps -- the Plan's start and its last
// save -- from the ledger, and a Birth Plan's masthead.
func withTrail(r *http.Request, tx *sql.Tx, practiceID string, out *InstanceResponse) error {
	if err := withMasthead(r.Context(), tx, out); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	started, err := planStamp(r, tx, practiceID, out.EngagementID, startedAction(out.PlanType))
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return err
	}
	edited, err := planStamp(r, tx, practiceID, out.EngagementID, editedAction(out.PlanType))
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return err
	}
	out.Started, out.LastEdited = started, edited
	return nil
}

// writeInstance answers status with out, its audit stamps and masthead
// filled in from the ledger.
func writeInstance(w apierr.Reply[InstanceResponse], r *http.Request, c staffauth.Call, status int, out InstanceResponse) {
	if err := withTrail(r, c.Tx, c.PracticeID, &out); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(status, out)
}

// AnswerChange is one answer the person at the form changed: what it held
// when the form opened, and what it is to hold now. A missing value is no
// answer.
type AnswerChange struct {
	FieldID string `json:"fieldId"`
	Was     Answer `json:"was,omitzero"`
	Answer  Answer `json:"answer,omitzero"`
}

// PatchInstanceRequest is the body of a PATCH Plan Instance request: the
// answers the person changed, and no others (#4191).
type PatchInstanceRequest struct {
	Changes []AnswerChange `json:"changes"`
}

// AnswerConflictResponse is the 409 a PATCH answers when a changed answer
// was also changed by somebody else since the form opened: which fields,
// and every answer as the Plan holds it now. Nothing was written.
type AnswerConflictResponse struct {
	apierr.APIError
	Conflicts []string `json:"conflicts,omitempty"`
	Answers   Answers  `json:"answers,omitempty"`
}

// MsgAnswersChanged is the message of an AnswerConflictResponse.
const MsgAnswersChanged = "Answers changed since the form opened. Nothing was saved."

// nonEmpty normalizes a nil Answers to an empty (non-nil) map, so it
// marshals to `{}` rather than JSON null -- both into the NOT NULL
// answers column and into an HTTP response -- and leaves out an answer
// that is null, so no value on the wire is.
func (a Answers) nonEmpty() Answers {
	out := make(Answers, len(a))
	for id, answer := range a {
		if answer != nil {
			out[id] = answer
		}
	}
	return out
}

// PostInstanceHandler creates a Plan Instance for :engagementId +
// :planType, snapshotting the Practice's current Plan Template fields.
// Fails with 404 if the Practice has no template for :planType -- this
// shouldn't happen post-#63 (every Practice gets seeded defaults at
// signup), but a predictable 404 beats a crash or a silently-empty
// snapshot. Fails with 409 if a Plan Instance already exists for this
// Engagement + plan type (POST creates; PatchInstanceHandler edits). Must
// be mounted behind staffauth.Middleware.
func PostInstanceHandler() apierr.Endpoint[InstanceResponse] {
	return instanceHandler(func(w apierr.Reply[InstanceResponse], r *http.Request, c staffauth.Call, planType string) {
		if !clientstanding.ActStartPlan.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
			return
		}
		if planType == birthPlanType && refuseBirthPlanStart(w, r, c.Tx, c.EngagementID) {
			return
		}

		fields, ok := requireTemplateFields(w, r, c.Tx, c.PracticeID, planType)
		if !ok {
			return
		}

		fieldsJSON, err := json.Marshal(fields)
		if err != nil {
			// coverage:ignore reason: Field always marshals cleanly, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if _, err := c.Tx.ExecContext(r.Context(),
			`INSERT INTO plan_instances (engagement_id, plan_type, fields, changed_at) VALUES ($1, $2, $3, $4)`,
			c.EngagementID, planType, fieldsJSON, clock.Now(r.Context()),
		); err != nil {
			if pgerr.IsUniqueViolation(err) {
				apierr.WriteError(w, "a plan instance already exists for this work and plan type", http.StatusConflict)
				return
			}
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// jscpd:ignore-start -- the refusal each handler writes after its own record
		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), startedAction(planType), nil); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		// jscpd:ignore-end

		out := InstanceResponse{EngagementID: c.EngagementID, PlanType: planType, Fields: fields, Answers: Answers{}}
		writeInstance(w, r, c, http.StatusCreated, out)
	}, false)
}

// The two refusals refuseBirthPlanStart answers with, read by Staff.
const (
	MsgBirthPlanOnPostpartum = "A Birth Plan can't be started on postpartum care."
	MsgBirthPlanAfterOutcome = "A Birth Plan can't be started now: the birth outcome is recorded."
)

// refuseBirthPlanStart is engagement.OffersBirthPlanToStart enforced at
// the write (#2277, #2317): a postpartum Engagement, or one whose birth
// outcome is recorded, gets no new Birth Plan, whatever the screen drew.
func refuseBirthPlanStart(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID string) bool {
	inputs, err := fetchBirthPlanInputs(r.Context(), tx, engagementID)
	if err != nil {
		// coverage:ignore reason: resolveInstanceRequest already confirmed the row exists; a query failure here is a DB-level fault, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return true
	}
	if engagement.OffersBirthPlanToStart(inputs) {
		return false
	}
	msg := MsgBirthPlanAfterOutcome
	if inputs.Kind != engagement.KindBirth {
		msg = MsgBirthPlanOnPostpartum
	}
	apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msg, nil)
	return true
}

// GetInstanceHandler views the Plan Instance for :engagementId +
// :planType, narrowed by ADR-0008's attachment rule for a contractor
// Doula, same as engagement.DetailHandler. Must be mounted behind
// staffauth.Middleware.
func GetInstanceHandler() apierr.Endpoint[InstanceResponse] {
	return instanceHandler(func(w apierr.Reply[InstanceResponse], r *http.Request, c staffauth.Call, planType string) {
		fields, answers, clientAcknowledgedAt, ok := loadInstanceForStaff(w, r, c.Tx, c.EngagementID, planType)
		if !ok {
			return
		}

		out := InstanceResponse{EngagementID: c.EngagementID, PlanType: planType, Fields: fields, Answers: answers, ClientAcknowledgedAt: clientAcknowledgedAt}
		writeInstance(w, r, c, http.StatusOK, out)
	}, true)
}

// loadInstanceForStaff reads the Plan Instance for engagementID +
// planType on the calling Staff member's own tx, for a request
// instanceHandler already narrowed by ADR-0008's attachment rule --
// shared by GetInstanceHandler (JSON, above) and
// GetBirthPlanPDFHandler (#306, pdf.go), so the two surfaces can never
// drift on who can reach an instance. Writes the appropriate error
// response itself and returns ok=false on any failure; callers just
// return in that case. Answers is already normalized (nonEmpty), so a
// caller never re-applies it.
func loadInstanceForStaff(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID, planType string) (fields []Field, answers Answers, clientAcknowledgedAt *time.Time, ok bool) {
	fields, rawAnswers, clientAcknowledgedAt, err := fetchInstance(r.Context(), tx, engagementID, planType)
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, noPlanInstanceFound, http.StatusNotFound)
		return nil, nil, nil, false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, nil, nil, false
	}
	return fields, rawAnswers.nonEmpty(), clientAcknowledgedAt, true
}

// PatchInstanceHandler writes the answers the person changed on the Plan
// Instance for :engagementId + :planType and leaves every other answer as
// the row holds it, under a row lock (#4191). A change is refused, and the
// whole request with it, when the stored answer is neither what the form
// opened on nor what the change asks for; an answer already as asked is
// left alone, so a request sent twice is not in conflict with itself. The
// Fields snapshot is fixed at creation and never editable here. Must be
// mounted behind staffauth.Middleware.
func PatchInstanceHandler() apierr.Endpoint[InstanceResponse] {
	return instanceHandler(func(w apierr.Reply[InstanceResponse], r *http.Request, c staffauth.Call, planType string) {
		var req PatchInstanceRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		fields, answers, clientAcknowledgedAt, ok := lockInstance(w, r, c, planType)
		if !ok {
			return
		}

		asked := Answers{}
		for i, change := range req.Changes {
			if _, twice := asked[change.FieldID]; twice {
				apierr.WriteError(w, "field id named twice: "+change.FieldID, http.StatusBadRequest)
				return
			}
			if canonical(change.Answer) == nil {
				req.Changes[i].Answer = nil
			}
			asked[change.FieldID] = req.Changes[i].Answer
		}
		if errMsg := validateChanges(fields, asked); errMsg != "" {
			apierr.WriteError(w, errMsg, http.StatusBadRequest)
			return
		}

		var conflicts []string
		var due []AnswerChange
		for _, change := range req.Changes {
			switch stored := answers[change.FieldID]; {
			case sameAnswer(stored, change.Answer):
			case sameAnswer(stored, change.Was):
				due = append(due, change)
			default:
				conflicts = append(conflicts, change.FieldID)
			}
		}
		if len(conflicts) > 0 {
			apierr.WriteJSON(w, http.StatusConflict, AnswerConflictResponse{
				Code:      apierr.CodeConflict,
				Message:   MsgAnswersChanged,
				Conflicts: conflicts,
				Answers:   answers.nonEmpty(),
			})
			return
		}

		written := make([]map[string]string, 0, len(due))
		for _, change := range due {
			written = append(written, map[string]string{"fieldId": change.FieldID, "question": labelOf(fields, change.FieldID)})
			answers[change.FieldID] = change.Answer
		}
		answers = answers.nonEmpty()
		if len(written) > 0 {
			answersJSON, err := json.Marshal(answers)
			if err != nil {
				// coverage:ignore reason: Answers always marshals cleanly, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			clientAcknowledgedAt, ok = storeAnswers(w, r, c, planType, answersJSON,
				map[string]any{"planType": planType, "answers": written})
			if !ok {
				// coverage:ignore reason: storeAnswers reports false only on a DB write failure, not exercised by unit tests
				return
			}
		}

		out := InstanceResponse{EngagementID: c.EngagementID, PlanType: planType, Fields: fields, Answers: answers, ClientAcknowledgedAt: clientAcknowledgedAt}
		writeInstance(w, r, c, http.StatusOK, out)
	}, false)
}

// lockInstance reads the Plan Instance with its row locked to the end of
// the request's tx, so a second save waits and reads what this one wrote.
// Writes the error response itself and returns ok=false on a failure.
func lockInstance(w http.ResponseWriter, r *http.Request, c staffauth.Call, planType string) (fields []Field, answers Answers, clientAcknowledgedAt *time.Time, ok bool) {
	if _, err := c.Tx.ExecContext(r.Context(),
		`SELECT 1 FROM plan_instances WHERE engagement_id = $1 AND plan_type = $2 FOR UPDATE`,
		c.EngagementID, planType,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, nil, nil, false
	}
	return loadInstanceForStaff(w, r, c.Tx, c.EngagementID, planType)
}

// sameAnswer reports whether two values are one answer: an empty text or
// list is no answer, and the order options were ticked in does not matter.
func sameAnswer(a, b Answer) bool {
	return reflect.DeepEqual(canonical(a), canonical(b))
}

// canonical is the form two values of one answer compare equal in.
func canonical(a Answer) any {
	switch v := a.(type) {
	case string:
		if v == "" {
			return nil
		}
	case []any:
		if len(v) == 0 {
			return nil
		}
		options := make([]string, len(v))
		for i, option := range v {
			options[i] = fmt.Sprint(option)
		}
		slices.Sort(options)
		return options
	}
	return a
}

// validateChanges is validateAnswers over what a request asks for, where a
// cleared answer still has to name a question of the Plan.
func validateChanges(fields []Field, asked Answers) string {
	for id, answer := range asked {
		if answer == nil && labelOf(fields, id) == "" {
			return "unknown field id: " + id
		}
	}
	return validateAnswers(fields, asked.nonEmpty())
}

// labelOf is the question fieldID asks, or empty for a section header or
// a field the Plan does not hold.
func labelOf(fields []Field, fieldID string) string {
	for _, f := range fields {
		if f.ID == fieldID && f.Type != fieldTypeSectionHeader {
			return f.Label
		}
	}
	return ""
}

// storeAnswers writes answersJSON as the whole answer set of the Plan
// Instance and, when it changed an answer, records the edit in the ledger
// with diff. Writes the error response itself and returns ok=false on a
// failure.
//
// A Staff edit that changes the stored answers resets the Client's
// acknowledgment (#301): the CASE compares the row's pre-update `answers`
// with the incoming value in the one statement. The same test moves
// changed_at (#2209) and decides the ledger row (#2581), so the three
// cannot disagree.
func storeAnswers(w http.ResponseWriter, r *http.Request, c staffauth.Call, planType string, answersJSON []byte, diff any) (clientAcknowledgedAt *time.Time, ok bool) {
	var acknowledged sql.NullTime
	var answersChanged bool
	if err := c.Tx.QueryRowContext(r.Context(),
		`WITH was AS (
		     SELECT answers IS DISTINCT FROM $1::jsonb AS changed
		     FROM plan_instances
		     WHERE engagement_id = $2 AND plan_type = $3
		 )
		 UPDATE plan_instances
		 SET answers = $1::jsonb,
		     client_acknowledged_at = CASE WHEN answers IS DISTINCT FROM $1::jsonb THEN NULL ELSE client_acknowledged_at END,
		     changed_at = CASE WHEN answers IS DISTINCT FROM $1::jsonb THEN $4 ELSE changed_at END
		 WHERE engagement_id = $2 AND plan_type = $3
		 RETURNING client_acknowledged_at, (SELECT changed FROM was)`,
		answersJSON, c.EngagementID, planType, clock.Now(r.Context()),
	).Scan(&acknowledged, &answersChanged); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, false
	}
	if answersChanged {
		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), editedAction(planType), diff); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return nil, false
		}
	}
	return nullTimePtr(acknowledged), true
}

// PutAnswerRequest is the body of a PUT of one answer: the answer's value,
// or null (or no key) to clear it.
type PutAnswerRequest struct {
	Answer any `json:"answer"`
}

// PutAnswerHandler (#3032) sets or clears one answer of the Plan Instance
// for :engagementId + :planType, leaving every other answer as the row
// holds it. The read-merge-write happens under a row lock, so two Staff
// members saving different questions at once both land, where
// a whole-set replacement would let the later write drop
// the earlier one. The ledger row names the question. Must be mounted
// behind staffauth.Middleware.
func PutAnswerHandler() apierr.Endpoint[InstanceResponse] {
	return instanceHandler(func(w apierr.Reply[InstanceResponse], r *http.Request, c staffauth.Call, planType string) {
		var req PutAnswerRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		fieldID := r.PathValue("fieldId")

		fields, answers, _, ok := lockInstance(w, r, c, planType)
		if !ok {
			return
		}

		var field Field
		for _, f := range fields {
			if f.ID == fieldID {
				field = f
			}
		}
		if field.ID == "" {
			apierr.WriteError(w, "unknown field id: "+fieldID, http.StatusBadRequest)
			return
		}

		if req.Answer == nil {
			delete(answers, fieldID)
		} else {
			answers[fieldID] = req.Answer
			if errMsg := validateAnswers(fields, Answers{fieldID: req.Answer}); errMsg != "" {
				apierr.WriteError(w, errMsg, http.StatusBadRequest)
				return
			}
		}

		answersJSON, err := json.Marshal(answers)
		if err != nil {
			// coverage:ignore reason: Answers always marshals cleanly, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		clientAcknowledgedAt, ok := storeAnswers(w, r, c, planType, answersJSON,
			map[string]string{"planType": planType, "fieldId": field.ID, "question": field.Label})
		if !ok {
			// coverage:ignore reason: storeAnswers reports false only on a DB write failure, not exercised by unit tests
			return
		}

		out := InstanceResponse{EngagementID: c.EngagementID, PlanType: planType, Fields: fields, Answers: answers, ClientAcknowledgedAt: clientAcknowledgedAt}
		writeInstance(w, r, c, http.StatusOK, out)
	}, false)
}

// editedAction is the activity action a save of planType records (#2066):
// one action per plan, so a reader names the plan from the action alone
// and the portal reader can leave the staff-only Care Plan out by action.
// planType has already passed planTypeFromPath, so it is one of the two.
func editedAction(planType string) activity.EngagementAction {
	if planType == birthPlanType {
		return activity.ActionBirthPlanEdited
	}
	return activity.ActionCarePlanEdited
}

// startedAction is the activity action starting planType records (#2133),
// one per plan for editedAction's reason.
func startedAction(planType string) activity.EngagementAction {
	if planType == birthPlanType {
		return activity.ActionBirthPlanStarted
	}
	return activity.ActionCarePlanStarted
}

// fetchInstance reads the field snapshot, answers, and Client
// acknowledgment (#301) stored for engagementID + planType, reporting
// sql.ErrNoRows (wrapped, so errors.Is still matches) if no Plan Instance
// exists yet -- callers
// translate that into a 404.
func fetchInstance(ctx context.Context, tx *sql.Tx, engagementID, planType string) ([]Field, Answers, *time.Time, error) {
	var rawFields, rawAnswers []byte
	var clientAcknowledgedAt sql.NullTime
	err := tx.QueryRowContext(ctx,
		`SELECT fields, answers, client_acknowledged_at FROM plan_instances WHERE engagement_id = $1 AND plan_type = $2`,
		engagementID, planType,
	).Scan(&rawFields, &rawAnswers, &clientAcknowledgedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil, nil, fmt.Errorf("plans: fetch instance: %w", err)
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, nil, nil, fmt.Errorf("plans: fetch instance: %w", err)
	}

	var fields []Field
	if err := json.Unmarshal(rawFields, &fields); err != nil {
		// coverage:ignore reason: stored JSON is always written by PostInstanceHandler, not exercised by unit tests
		return nil, nil, nil, fmt.Errorf("plans: unmarshal instance fields: %w", err)
	}
	var answers Answers
	if err := json.Unmarshal(rawAnswers, &answers); err != nil {
		// coverage:ignore reason: stored JSON is always written by storeAnswers, not exercised by unit tests
		return nil, nil, nil, fmt.Errorf("plans: unmarshal instance answers: %w", err)
	}
	return fields, answers, nullTimePtr(clientAcknowledgedAt), nil
}

// nullTimePtr converts a scanned sql.NullTime to a *time.Time, the shape
// InstanceResponse.ClientAcknowledgedAt marshals -- nil rather than a
// zero time.Time when the column is NULL.
func nullTimePtr(t sql.NullTime) *time.Time {
	if !t.Valid {
		return nil
	}
	return &t.Time
}

// validateAnswers checks each entry in answers against the field it
// claims to answer in fields, mirroring normalizeFields's rigor for
// Plan Templates. Returns a non-empty error message on the first invalid
// entry, matching normalizeFields's return shape.
func validateAnswers(fields []Field, answers Answers) string {
	fieldByID := make(map[string]Field, len(fields))
	for _, f := range fields {
		fieldByID[f.ID] = f
	}

	for id, val := range answers {
		f, ok := fieldByID[id]
		if !ok {
			return "unknown field id: " + id
		}

		switch f.Type { //nolint:exhaustive // the two text types share the default
		case fieldTypeSectionHeader:
			return "field " + id + " of type section_header cannot have an answer"
		case fieldTypeCheckbox:
			if _, ok := val.(bool); !ok {
				return "field " + id + " requires a boolean answer"
			}
		case fieldTypeSingleSelect:
			s, ok := val.(string)
			if !ok || !slices.Contains(f.Options, s) {
				return "field " + id + " requires one of its options"
			}
		case fieldTypeMultiSelect:
			values, ok := val.([]any)
			if !ok {
				return "field " + id + " requires an array of its options"
			}
			for _, v := range values {
				s, ok := v.(string)
				if !ok || !slices.Contains(f.Options, s) {
					return "field " + id + " requires an array of its options"
				}
			}
		default: // short_text, long_text
			if _, ok := val.(string); !ok {
				return "field " + id + " requires a string answer"
			}
		}
	}
	return ""
}
