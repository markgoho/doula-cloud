package contracts

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/reminder"
	"doula-cloud/api/internal/staffauth"
)

// MergeFieldValues is a Contract's filled-in merge field values, keyed by
// merge field key (e.g. "client_name"), mirroring plans.Answers but
// string-only -- every merge field in a Contract Template's prose is
// plain text (client name, price, engagement dates, scope of service),
// unlike a Plan Template's typed fields.
type MergeFieldValues map[string]string

// ContractResponse is the body of the POST/GET/PUT Contract responses:
// the Practice's Contract Template prose as it was snapshotted at
// creation, the merge field keys parsed out of that prose, and whatever
// has been filled in so far.
type ContractResponse struct {
	EngagementID string           `json:"engagementId"`
	Status       Status           `json:"status"`
	Prose        string           `json:"prose"`
	MergeFields  []string         `json:"mergeFields"`
	Values       MergeFieldValues `json:"values"`
	// AmountChangedAt is when amount_cents last moved after creation --
	// an Owner/Admin override (amount.go) or a rate-driven reprice
	// (#968, practicerate.PutRateHandler) -- so a reader can see the
	// price changed and when without hunting the activity ledger for
	// it. Nil while the Contract still carries its as-created amount.
	// Never set for an ambient contractor (shapeForReader), the same
	// gate the "price" merge-field value itself is read through --
	// ADR-0008's money tier as amended by #282.
	AmountChangedAt *time.Time `json:"amountChangedAt,omitzero"`
	// VoidRequests is #971's own addition: every void request against
	// this Contract row, newest first, regardless of who asked or who is
	// reading -- unlike Values, a request's reason and outcome carry no
	// price, so nothing here needs ADR-0008's contractor redaction.
	// Populated by GetContractHandler and by every void-request write
	// handler's own response; omitted (not merely empty) for a Contract
	// nobody has ever asked to void, which is the common case.
	VoidRequests []VoidRequestSummary `json:"voidRequests,omitempty"`
	// HasSignedPDF reports that a Signed PDF exists for this Engagement
	// -- the one fact a screen needs to decide whether to offer the
	// download control, and the same fact the Signed-PDF routes key on
	// (signedPDFObjectPath). Never omitempty: a screen reading this
	// field has to be able to tell false from absent, and false is the
	// answer that hides a control. Not a status read: a voided Contract
	// whose PDF was preserved (#299) reports true, and a Draft or an
	// unsigned Sent Contract reports false. Filled by writeContract, not
	// by any handler for itself, so a route added later cannot forget it
	// and quietly hide a Client's own copy of what she signed (#1119).
	HasSignedPDF bool `json:"hasSignedPdf"`
	// Sent and Signed answer "how did this Contract come to be?" on the
	// Staff Engagement page (#2104): when it was sent and by whom, read
	// from the contract_sent row the activity ledger already holds, and
	// when it was signed and the full legal name typed to sign it, read
	// from the Contract's own signing columns (00018). Filled by
	// writeContract for a Staff reader only, so every Staff response --
	// a send's included -- carries them; omitted until each has
	// happened. A voided Contract keeps both: voiding ends the agreement,
	// never the record that it was made.
	//
	// Drafted (#2755) is the Draft step's own stamp: when this Contract row
	// was made, from contracts.created_at, and by whom, from created_by. By
	// is empty where created_by is null (a backfilled row whose Activity is
	// gone); a Contract redrafted after a void is a new row with its own.
	Drafted *activitypage.Stamp `json:"drafted,omitzero"`
	Sent    *activitypage.Stamp `json:"sent,omitzero"`
	Signed  *activitypage.Stamp `json:"signed,omitzero"`
	// Voided (#4462) is a Staff read's, on a voided Contract. By is empty
	// where nobody is on record and where the Client's erasure voided it,
	// which VoidedByErasure says.
	Voided          *activitypage.Stamp `json:"voided,omitzero"`
	VoidedByErasure bool                `json:"voidedByErasure,omitzero"`
	// OpenedAt is when the Client first opened it, a Staff read's only.
	OpenedAt *time.Time `json:"openedAt,omitzero"`
	// Reminded is the latest reminder a Staff member asked for about this
	// Contract (#2951), who asked, and whether the mail was queued, sent
	// or never delivered (#2978); a Staff read's only, omitted until one
	// has been asked for.
	Reminded *ContractReminder `json:"reminded,omitzero"`
	// CanRemind and CanRemindOn are a Staff read's, on a Sent Contract:
	// whether a reminder goes out now, and when it cannot, the
	// Practice-zone day it can. They come from the rule the reminder
	// endpoint enforces (#2978).
	CanRemind   bool   `json:"canRemind,omitempty"`
	CanRemindOn string `json:"canRemindOn,omitempty"`
	// RemindWithheld says why Remind is not offered (#2981), one of the
	// withheld reasons, when a Sent Contract cannot be reminded.
	RemindWithheld reminder.Withheld `json:"remindWithheld,omitempty"`
	// ID is the current Contract's id, which the Contracts list's row
	// anchors to. Earlier is a Staff read's: the voided Contracts it
	// replaced (#2958), newest first.
	ID      string            `json:"id,omitempty"`
	Earlier []EarlierContract `json:"earlier,omitempty"`
	// Version is a Client read's: with ID, what a signature must name (#4240).
	Version int64 `json:"version,omitzero"`
	// AmountCents and the rates in PostpartumHours are absent for a
	// contractor (ADR-0008). Terms are the lines the Signed PDF prints for
	// the hours (#4282), and Revision names the Draft a save was made from.
	AmountCents     *int64           `json:"amountCents,omitzero"`
	PostpartumHours *PostpartumHours `json:"postpartumHours,omitzero"`
	Terms           []carehours.Term `json:"terms,omitempty"`
	Revision        string           `json:"revision,omitempty"`
	// AddedHours are the hours added since it was signed (#4284), oldest
	// first. AmountCents counts the agreed ones; PostpartumHours and Terms
	// stay what was signed.
	AddedHours []AddedHours `json:"addedHours,omitempty"`
	// OpenInvoices is an Owner's and an Admin's, on a Signed Contract: what
	// voiding it asks about (#4433), the soonest due first.
	OpenInvoices []ContractInvoice `json:"openInvoices,omitempty"`
}

// contractBody is the part of a Contract response its row answers.
func contractBody(engagementID string, ct contractRow) ContractResponse {
	mergeFields := extractMergeFields(ct.Prose)
	out := ContractResponse{
		EngagementID:    engagementID,
		Status:          ct.Status,
		Prose:           ct.Prose,
		MergeFields:     mergeFields,
		Values:          withResolvedPrice(mergeFields, ct.Values.nonEmpty(), ct.AmountCents-ct.AddedCents),
		AmountChangedAt: ct.AmountChangedAt,
		AmountCents:     &ct.AmountCents,
		PostpartumHours: postpartumHoursOf(ct.Hours),
		Terms:           ct.Hours.Terms(true),
	}
	if ct.Status == StatusDraft {
		out.Revision = ct.Revision
	}
	return out
}

// PutContractRequest is the body of a PUT Contract request: a full
// replacement of Values, so the object sent is the whole state. It
// deliberately carries no Status field -- a Contract's status is never
// client-settable through this endpoint, and Go's JSON decoder silently
// ignores an incoming "status" key that has nowhere to bind.
//
// Terms, when sent, changes how the care is sold (#4282). Revision is the one
// the form was filled in from: a save that would change a Draft someone else
// has changed since is refused.
type PutContractRequest struct {
	Values   MergeFieldValues `json:"values"`
	Terms    *ContractTerms   `json:"terms,omitzero"`
	Revision string           `json:"revision,omitempty"`
}

// writeContract is how every Contract-shaped response leaves this
// package. It fills the one ContractResponse field no construction site
// computes for itself -- HasSignedPDF, read through signedPDFObjectPath,
// the same lookup the Signed-PDF routes stream from -- and then writes
// out under status.
//
// It exists so the fact a screen gates its download control on and the
// fact the route enforces are one fact rather than two that agree today
// (#1119). A handler builds the rest of the response and hands it over;
// forgetting to ask about the PDF is not a thing a caller can do,
// because asking is not a caller's job.
//
// out.EngagementID is the Engagement asked about: every construction
// site sets it, and it is the same id the caller's own tx is scoped to.
func writeContract(w apierr.Reply[ContractResponse], r *http.Request, c staffauth.Call, status int, out ContractResponse) {
	writeContractFor(w, r, c.Tx, &c, status, out)
}

// writeClientContract is writeContract for the Client portal's own reads
// (client.go, sign.go). They run with no Practice scope, under which the
// ledger reads nothing, so the trail is a Staff read only rather than one
// that is quietly empty there. The Client reads what she agreed to pay, so
// nothing is shaped away.
func writeClientContract(w apierr.Reply[ContractResponse], r *http.Request, tx *sql.Tx, status int, out ContractResponse) {
	writeContractFor(w, r, tx, nil, status, out)
}

// writeContractFor is the one place a Contract response is finished:
// staff is the Staff caller, or nil for the Client portal.
func writeContractFor(w apierr.Reply[ContractResponse], r *http.Request, tx *sql.Tx, staff *staffauth.Call, status int, out ContractResponse) {
	_, hasSignedPDF, err := signedPDFObjectPath(r.Context(), tx, out.EngagementID)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	out.HasSignedPDF = hasSignedPDF
	out.AddedHours, err = listAddedHours(r.Context(), tx, out.EngagementID, staff == nil)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	if staff != nil {
		err = readContractTrail(r.Context(), tx, staff.PracticeID, &out)
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if out.Status == StatusSent {
			var rule remindRule
			rule, err = remindStateOf(r.Context(), tx, staff.PracticeID, out.EngagementID)
			out.CanRemind, out.CanRemindOn, out.RemindWithheld = rule.Can, rule.On, rule.Why
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			if err != nil {
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		out.ID, out.Earlier, err = contractHistory(r.Context(), tx, out.EngagementID)
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if out.Status == StatusSigned && staff.Reader.IsOwnerOrAdmin() {
			var invoices []ContractInvoice
			invoices, err = contractInvoices(r.Context(), tx, staff.PracticeID, out.ID)
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			if err != nil {
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			out.OpenInvoices = openInvoices(invoices)
		}
		out = shapeForReader(staff.Reader, out)
	}
	w.JSON(status, out)
}

// readContractTrail fills in when out's Contract -- the Engagement's newest,
// the one fetchContract reads -- was drafted, sent and voided and by whom,
// and when it was signed and under what name. A send is recorded against the
// Engagement, not the Contract, so the lookup starts at this Contract's
// own created_at: a voided predecessor's send came before it.
func readContractTrail(ctx context.Context, tx *sql.Tx, practiceID string, out *ContractResponse) error {
	var (
		contractID string
		createdAt  time.Time
		signedAt   sql.NullTime
		voidedAt   sql.NullTime
		signerName sql.NullString
		draftedBy  sql.NullString
		voidedBy   sql.NullString
	)
	if err := tx.QueryRowContext(ctx, contractTrailQuery, out.EngagementID).
		Scan(&contractID, &createdAt, &signedAt, &signerName, &out.OpenedAt, &draftedBy, &voidedAt, &voidedBy, &out.VoidedByErasure); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- every caller has just read or written this Contract
		return fmt.Errorf("contracts: read contract trail: %w", err)
	}
	out.Drafted = &activitypage.Stamp{At: createdAt, By: draftedBy.String}
	if signedAt.Valid {
		out.Signed = &activitypage.Stamp{At: signedAt.Time, By: signerName.String}
	}
	if voidedAt.Valid {
		out.Voided = &activitypage.Stamp{At: voidedAt.Time, By: voidedBy.String}
	}
	var err error
	out.Sent, err = activitypage.Latest(ctx, tx, activitypage.LatestQuery{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   out.EngagementID,
		Action:      string(activity.ActionContractSent),
		NotBefore:   &createdAt,
	})
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return fmt.Errorf("contracts: read contract sent: %w", err)
	}
	out.Reminded, err = latestReminder(ctx, tx, contractID)
	return err
}

var contractTrailQuery = `SELECT c.id, c.created_at, c.signed_at, c.signer_full_name, c.opened_at, ` + staffNameSQL("c.created_by") + `,
	       c.voided_at, ` + staffNameSQL("c.voided_by") + `, c.voided_by_erasure
	  FROM contracts c
	 WHERE c.engagement_id = $1 ORDER BY c.created_at DESC, c.id DESC LIMIT 1`

// mergeFieldPattern matches a {{merge_field_key}} placeholder in Contract
// Template prose.
var mergeFieldPattern = regexp.MustCompile(`\{\{\s*([A-Za-z0-9_]+)\s*\}\}`)

// extractMergeFields parses the merge field keys out of prose, in
// first-occurrence order with duplicates removed. Merge field keys are a
// pure function of prose, so this runs on every read/write rather than
// storing the list in a second column -- prose is itself frozen at
// Contract creation, so the result is stable for the row's lifetime.
// Prose with no merge field gives an empty, non-nil slice, so every
// Contract response marshals mergeFields as `[]` and never as null
// (#1776).
func extractMergeFields(prose string) []string {
	seen := make(map[string]bool)
	keys := []string{}
	for _, match := range mergeFieldPattern.FindAllStringSubmatch(prose, -1) {
		key := match[1]
		if seen[key] {
			continue
		}
		seen[key] = true
		keys = append(keys, key)
	}
	return keys
}

// nonEmpty normalizes a nil MergeFieldValues to an empty (non-nil) map,
// so it marshals to `{}` rather than JSON null -- both into the NOT NULL
// merge_field_values column and into an HTTP response.
func (v MergeFieldValues) nonEmpty() MergeFieldValues {
	if v == nil {
		return MergeFieldValues{}
	}
	return v
}

// PostContractHandler creates a Draft Contract for :engagementId,
// snapshotting the Practice's current Contract Template prose. Fails
// with 404 if the Practice has no Contract Template row -- this
// shouldn't happen post-#67 (every Practice gets one seeded at signup),
// but a predictable 404 beats a crash. Fails with 409 if a Contract
// already exists for this Engagement (POST creates; PutContractHandler
// edits). Declared staffauth.AnyStaff at the mount (#282, #970): whoever
// reaches the Engagement at all -- Owner, Admin, an employed Doula, or a
// contractor on a granted attachment -- may create. Must be mounted
// through idempotency.Router.ExemptGated.
func PostContractHandler() apierr.Endpoint[ContractResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ContractResponse], r *http.Request, c staffauth.Call) {
		var req PostContractRequest
		if !apierr.DecodeJSONOptional(w, r, &req) {
			return
		}
		if err := carehours.HoldToPrice(r.Context(), c.Tx, c.PracticeID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := holdPracticeAndClient(r.Context(), c.Tx, c.EngagementID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		// Before the merge fields are resolved: an erased record's
		// would render as the placeholder name and nothing else.
		if !clientstanding.ActCreateContract.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
			return
		}
		prose, ok := requireTemplateProse(w, r, c)
		if !ok {
			return
		}

		mergeFields := extractMergeFields(prose)
		values, err := resolveMergeFieldValues(r.Context(), c.Tx, c.EngagementID, mergeFields)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// #967: a Contract's amount is snapshotted from the Practice's
		// rate card at creation, never left for Staff to type in. No
		// rate for the Engagement's kind means no Contract -- refused
		// before any row is written, naming the kind so an Owner or
		// Admin knows exactly what to set.
		card, err := readRateCard(r.Context(), c)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		agreed, refusal := card.price(req.Terms, nil, c.Reader.IsOwnerOrAdmin())
		if refusal != nil {
			refusal.write(w)
			return
		}

		valuesJSON, err := json.Marshal(values)
		if err != nil {
			// coverage:ignore reason: MergeFieldValues always marshals cleanly, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		var contractID string
		if err := c.Tx.QueryRowContext(r.Context(),
			`INSERT INTO contracts (engagement_id, prose, merge_field_values, amount_cents, created_by,
			     amount_overridden, postpartum_minutes, overnight_minutes, hourly_cents, overnight_hourly_cents, included_minutes_overridden)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
			c.EngagementID, prose, valuesJSON, agreed.amountCents, c.StaffID,
			agreed.overridden, agreed.hours.Minutes, agreed.hours.OvernightMinutes, agreed.hours.HourlyCents, agreed.hours.OvernightHourlyCents, agreed.includedOverridden,
		).Scan(&contractID); err != nil {
			if pgerr.IsUniqueViolation(err) {
				apierr.WriteError(w, "This care already has a Contract", http.StatusConflict)
				return
			}
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		// #972: ActionContractCreated carries no price -- it is no longer
		// in the money set (an employed Doula performs this act herself
		// under #282), so any diff here is unrestricted and readable by
		// a contractor too. The price this Contract was created with is
		// recorded separately below, as ActionContractPriced, which
		// stays in the money set.
		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionContractCreated, nil, activity.About(activity.DiffKeyContractID, contractID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// ActionContractPriced: amountCentsBefore is always 0 here --
		// nothing existed to have carried a price before this Contract
		// did -- mirroring the shape PutContractAmountHandler's own
		// activity.AmountDiff already uses for an override.
		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionContractPriced, activity.AmountDiff{AmountCentsBefore: 0, AmountCentsAfter: agreed.amountCents, HourlyRates: activity.HourlyRatesOf(carehours.Hours{}, agreed.hours)}, activity.About(activity.DiffKeyContractID, contractID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		ct, ok := requireContract(w, r, c.Tx, c.EngagementID)
		if !ok {
			// coverage:ignore reason: the Contract was inserted above, in this transaction
			return
		}
		writeContract(w, r, c, http.StatusCreated, contractBody(c.EngagementID, ct))
	}, staffauth.Engagement())
}

// GetContractHandler views the Contract for :engagementId, for anyone
// who can reach the Engagement at all (narrowed by ADR-0008's attachment
// rule for a contractor Doula). #282 deleted the scope-vs-money split
// this handler used to enforce (ContractScope/ContractFull, ReadContract,
// the money_ merge-field-key convention): the premise both shared -- that
// a Client's money is hidden from a Doula -- was wrong for an employed
// Doula, and #282's named exit condition retires the split entirely
// rather than re-aiming it, since narrowing a contractor's read alone
// would need the same per-field classification back. #969 could not
// close that gap on its own -- with money no longer tagged at all, there
// was no single, reliable key left to gate a contractor's read on -- so
// a contractor on a granted attachment read every merge field value
// unfiltered in the interim, price included. #967's real amount_cents
// column gives price back exactly one reserved key, which is what
// shapeForReader gates on here: an Owner, an Admin, and an employed
// Doula all read it resolved; a contractor never does, the same "no
// price key reachable at all" guarantee the deleted split used to give.
// Must be mounted behind staffauth.Middleware.
func GetContractHandler() apierr.Endpoint[ContractResponse] {
	return contractHandler(func(w apierr.Reply[ContractResponse], r *http.Request, c staffauth.Call, ct contractRow) {
		viewContract(w, r, c, http.StatusOK, ct)
	}, staffauth.EngagementReach("This Engagement has no Contract"))
}

// PutContractHandler replaces the full Values map of the Contract for
// :engagementId -- the prose snapshot itself is fixed at creation and
// never editable via this endpoint. Only permitted while status =
// 'draft'; a Contract that has moved to sent/signed/voided 409s. Declared
// staffauth.AnyStaff at the mount (#282, #970), the same reach-only rule
// PostContractHandler carries -- until #967 gives a Contract a real
// amount column, "set values" still means filling in merge fields, which
// #282's write table treats as scope regardless of what a Practice's own
// Template prose names. Must be mounted through
// idempotency.Router.ExemptGated.
func PutContractHandler() apierr.Endpoint[ContractResponse] {
	return contractHandlerReading(requireDraftAtRates, func(w apierr.Reply[ContractResponse], r *http.Request, c staffauth.Call, ct contractRow) {
		if ok, refusal := TransitionEdit.Check(ct.Status); !ok {
			apierr.WriteError(w, refusal, http.StatusConflict)
			return
		}

		var req PutContractRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		req.Values = req.Values.nonEmpty()

		if _, present := req.Values[priceMergeKey]; present {
			apierr.WriteError(w, "The price comes from this Practice's rate card, so it can't be set here", http.StatusBadRequest)
			return
		}

		mergeFields := extractMergeFields(ct.Prose)
		if errMsg := validateMergeFieldValues(mergeFields, req.Values); errMsg != "" {
			apierr.WriteError(w, errMsg, http.StatusBadRequest)
			return
		}

		now := ct.priced()
		agreed := now
		if req.Terms != nil {
			card, err := readRateCard(r.Context(), c)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			var refusal *termsRefusal
			if agreed, refusal = card.price(req.Terms, &now, c.Reader.IsOwnerOrAdmin()); refusal != nil {
				refusal.write(w)
				return
			}
		}
		changed := changedMergeFields(ct.Values.nonEmpty(), req.Values)
		if len(changed) == 0 && agreed.equal(now) {
			writeContract(w, r, c, http.StatusOK, contractBody(c.EngagementID, ct))
			return
		}
		if req.Revision == "" && req.Terms != nil || req.Revision != "" && req.Revision != ct.Revision {
			apierr.Write(w, http.StatusConflict, apierr.CodeContractChanged, msgDraftChanged, nil)
			return
		}

		valuesJSON, err := json.Marshal(req.Values)
		if err != nil {
			// coverage:ignore reason: MergeFieldValues always marshals cleanly, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if _, err := c.Tx.ExecContext(r.Context(),
			`UPDATE contracts SET merge_field_values = $1, amount_cents = $2, amount_overridden = $3,
			     postpartum_minutes = $4, overnight_minutes = $5, hourly_cents = $6, overnight_hourly_cents = $7,
			     amount_changed_at = CASE WHEN amount_cents = $2 THEN amount_changed_at ELSE now() END, included_minutes_overridden = $9
			 WHERE id = $8`,
			valuesJSON, agreed.amountCents, agreed.overridden,
			agreed.hours.Minutes, agreed.hours.OvernightMinutes, agreed.hours.HourlyCents, agreed.hours.OvernightHourlyCents, ct.ID, agreed.includedOverridden,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if len(changed) > 0 {
			diff, err := json.Marshal(map[string][]string{"fields": changed})
			if err != nil {
				// coverage:ignore reason: a map of string slices always marshals cleanly, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionContractEdited, diff, activity.About(activity.DiffKeyContractID, ct.ID)); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		if err := recordTermsChanged(r.Context(), c, ct.ID, now, agreed); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		saved, ok := requireContract(w, r, c.Tx, c.EngagementID)
		if !ok {
			// coverage:ignore reason: the Contract was updated above, in this transaction
			return
		}
		writeContract(w, r, c, http.StatusOK, contractBody(c.EngagementID, saved))
	}, staffauth.Engagement())
}

// changedMergeFields names, sorted, every merge field whose value a save
// moves from before to after -- set, cleared or rewritten (#2520). Only
// the keys: a value such as the scope of service is free text the
// Activity diff never carries.
func changedMergeFields(before, after MergeFieldValues) []string {
	changed := []string{}
	for key, value := range after {
		if before[key] != value {
			changed = append(changed, key)
		}
	}
	for key, value := range before {
		if _, kept := after[key]; !kept && value != "" {
			changed = append(changed, key)
		}
	}
	slices.Sort(changed)
	return changed
}

// fetchContract reads the id, prose snapshot, status, and merge field
// values of engagementID's current Contract -- the most recently created
// row, per created_at DESC -- reporting sql.ErrNoRows (wrapped, so
// errors.Is still matches) if no Contract exists yet -- callers translate
// that into a 404. An Engagement can have more than one Contract row
// once Void-then-recreate (#72) is in play: at most one non-voided row
// at a time (contracts_engagement_id_active_key,
// 00020_contracts_recreate_after_void.sql), plus any number of superseded
// voided rows. "Most recent" is always the right one to surface here --
// either the in-flight Draft/Sent/Signed Contract, or, in the window
// right after a Void before Staff creates the next Draft, the just-voided
// row, so its terminal state still displays. Callers that mutate the row
// (Put/Send/Sign/Void) target the returned id directly, rather than
// re-deriving "the current row" via engagement_id in their own UPDATE,
// so a concurrent create-after-void can never make an UPDATE land on the
// wrong row.
// fetchContract's amountCents return is the real column #967 added --
// every caller that builds a response or renders prose resolves the
// "price" merge field from it via withResolvedPrice, rather than trusting
// any stored copy (there is none: price is never written into
// merge_field_values).
// amountChangedAt is nil while the Contract still carries the amount it
// was created with, and set the moment amount_cents last moved for any
// reason after creation -- an Owner/Admin override (amount.go) or a
// rate-driven reprice (#968, practicerate.PutRateHandler).
func fetchContract(ctx context.Context, tx *sql.Tx, engagementID string) (contractRow, error) {
	return scanContract(tx.QueryRowContext(ctx, currentContractQuery, engagementID))
}

// xmin changes with every write to the row, which is all a Draft's revision
// has to do: tell a save that the Draft it was made from is not the one there.
const (
	contractColumns = `SELECT id, prose, status, merge_field_values, amount_cents, amount_changed_at, version,
		 amount_overridden, postpartum_minutes, overnight_minutes, hourly_cents, overnight_hourly_cents, xmin::text, added_cents, included_minutes_overridden FROM contracts`
	contractByIDQuery    = contractColumns + ` WHERE id = $1`
	currentContractQuery = contractColumns + `
		 WHERE engagement_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`

	// Lock order: the Practice, the Client, then the Contract, as Erasure and
	// a Practice's final deletion take them. An Activity entry share-locks the
	// Practice, so an act that locks a Contract takes that lock first: a Staff
	// act in holdPracticeAndClient, a Client's in holdOwnRecord (#4240). The Client's
	// lock makes an Erasure wait before it looks for unpaid Invoices (#4248).
	// NO KEY, because an Invoice, a notice or a void request being written
	// holds a foreign-key share lock on the Contract (#4229).
	lockContractRow = ` FOR NO KEY UPDATE`
)

// holdPracticeAndClient is the start of lockContractRow's lock order. An act
// that takes it before it reads the Client's standing cannot be overtaken by an
// Erasure or a final deletion.
func holdPracticeAndClient(ctx context.Context, tx *sql.Tx, engagementID string) error {
	for _, hold := range []string{
		`SELECT 1 FROM practices WHERE id = (SELECT practice_id FROM engagements WHERE id = $1) FOR KEY SHARE`,
		`SELECT 1 FROM clients WHERE id = (SELECT client_id FROM engagements WHERE id = $1) FOR KEY SHARE`,
	} {
		if _, err := tx.ExecContext(ctx, hold, engagementID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("contracts: hold practice and client: %w", err)
		}
	}
	return nil
}

func lockContract(ctx context.Context, tx *sql.Tx, engagementID string) (contractRow, error) {
	if err := holdPracticeAndClient(ctx, tx, engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return contractRow{}, err
	}
	return scanContract(tx.QueryRowContext(ctx, currentContractQuery+lockContractRow, engagementID))
}

// LockCurrent locks engagementID's current Contract for the rest of tx, in
// lockContractRow's order, and returns its id, status and amount: what an
// Invoice being raised relies on. It returns a wrapped sql.ErrNoRows where
// the Engagement has no Contract.
func LockCurrent(ctx context.Context, tx *sql.Tx, engagementID string) (id string, status Status, amountCents int64, err error) {
	ct, err := lockContract(ctx, tx, engagementID)
	return ct.ID, ct.Status, ct.AmountCents, err
}

func scanContract(row *sql.Row) (contractRow, error) {
	var ct contractRow
	var rawValues []byte
	err := row.Scan(&ct.ID, &ct.Prose, &ct.Status, &rawValues, &ct.AmountCents, &ct.AmountChangedAt, &ct.Version,
		&ct.AmountOverridden, &ct.Hours.Minutes, &ct.Hours.OvernightMinutes, &ct.Hours.HourlyCents, &ct.Hours.OvernightHourlyCents, &ct.Revision, &ct.AddedCents, &ct.IncludedOverridden)
	if errors.Is(err, sql.ErrNoRows) {
		return contractRow{}, fmt.Errorf("contracts: fetch contract: %w", err)
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return contractRow{}, fmt.Errorf("contracts: fetch contract: %w", err)
	}

	if err := json.Unmarshal(rawValues, &ct.Values); err != nil {
		// coverage:ignore reason: stored JSON is always written by PostContractHandler/PutContractHandler, not exercised by unit tests
		return contractRow{}, fmt.Errorf("contracts: unmarshal merge field values: %w", err)
	}
	return ct, nil
}

// contractHandler is staffauth.Handler for a route that acts on the
// Engagement's current Contract: fn receives it already read, and an
// Engagement with no Contract yet never reaches fn.
func contractHandler(fn contractAct, opts ...staffauth.Option) apierr.Endpoint[ContractResponse] {
	return contractHandlerReading(requireContract, fn, opts...)
}

func lockedContractHandler(fn contractAct, opts ...staffauth.Option) apierr.Endpoint[ContractResponse] {
	return contractHandlerReading(requireLockedContract, fn, opts...)
}

type contractAct func(w apierr.Reply[ContractResponse], r *http.Request, c staffauth.Call, ct contractRow)

func contractHandlerReading(read func(http.ResponseWriter, *http.Request, *sql.Tx, string) (contractRow, bool), fn contractAct, opts ...staffauth.Option) apierr.Endpoint[ContractResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ContractResponse], r *http.Request, c staffauth.Call) {
		ct, ok := read(w, r, c.Tx, c.EngagementID)
		if !ok {
			return
		}
		fn(w, r, c, ct)
	}, opts...)
}

// requireContract is fetchContract for a handler: an Engagement with no
// Contract yet is a 404 and any other failure a 500, written here.
func requireContract(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID string) (contractRow, bool) {
	ct, err := fetchContract(r.Context(), tx, engagementID)
	return ct, contractRead(w, err)
}

func requireLockedContract(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID string) (contractRow, bool) {
	ct, err := lockContract(r.Context(), tx, engagementID)
	return ct, contractRead(w, err)
}

func contractRead(w http.ResponseWriter, err error) bool {
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, "This Engagement has no Contract", http.StatusNotFound)
		return false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	return true
}

// contractRow is the columns of a Contract that fetchContract reads.
type contractRow struct {
	ID               string
	Prose            string
	Status           Status
	Values           MergeFieldValues
	AmountCents      int64
	AddedCents       int64
	AmountChangedAt  *time.Time
	Version          int64
	AmountOverridden bool
	// IncludedOverridden is priced.includedOverridden.
	IncludedOverridden bool
	Hours              carehours.Hours
	Revision           string
}

// clientNameMergeKey and PracticeNameMergeKey are the merge fields this
// package resolves for the caller and stores in merge_field_values --
// per #258's brief, the Practice name and the Client's legal name
// (ADR-0017: client_name always resolves to the legal name, never the
// preferred one). Every other merge field -- engagement dates, scope of
// service, or any ad hoc token a Practice Owner wrote into its own
// prose -- has no column backing it and stays blank for Staff to fill
// in via PutContractHandler.
//
// #967 overturns this comment's original limit ("do not add columns to
// grow this set") for exactly one more key: priceMergeKey (price.go).
// The recorded reason a Contract's price is different from these two:
// client_name duplicates a fact that already lives on the Client, so
// growing this set with more of those would be duplication; a price has
// no other home in the system at all. It is not declared alongside these
// two because it does not work the same way -- it is resolved fresh at
// read/render time (withResolvedPrice) from a real column
// (contracts.amount_cents), never written into this row's
// merge_field_values, so there is no stored copy for PutContractHandler
// to let Staff overwrite the way it lets them overwrite these two.
const (
	clientNameMergeKey   = "client_name"
	PracticeNameMergeKey = "practice_name"
)

// resolveMergeFieldValues returns Draft Values with every merge field in
// the resolvable set (clientNameMergeKey, PracticeNameMergeKey) already
// filled in, for whichever of those two the Template's prose actually
// asks for -- one query against the Engagement, its Client and its
// Practice, rather than one query per resolvable field. Every other
// merge field is left for Staff to fill in via PutContractHandler,
// exactly as before.
func resolveMergeFieldValues(ctx context.Context, tx *sql.Tx, engagementID string, mergeFields []string) (MergeFieldValues, error) {
	wantsClientName := slices.Contains(mergeFields, clientNameMergeKey)
	wantsPracticeName := slices.Contains(mergeFields, PracticeNameMergeKey)
	if !wantsClientName && !wantsPracticeName {
		return MergeFieldValues{}, nil
	}

	var givenName, practiceName string
	var familyName sql.NullString
	if err := tx.QueryRowContext(ctx,
		`SELECT c.given_name, c.family_name, p.name
		 FROM engagements e
		 JOIN clients c ON c.id = e.client_id
		 JOIN practices p ON p.id = e.practice_id
		 WHERE e.id = $1`,
		engagementID,
	).Scan(&givenName, &familyName, &practiceName); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- staffauth.Engagement already proved the Engagement (and therefore its Client and Practice) exists
		return nil, fmt.Errorf("contracts: resolve merge field values: %w", err)
	}

	values := MergeFieldValues{}
	if wantsClientName {
		values[clientNameMergeKey] = personname.Legal(givenName, familyName.String)
	}
	if wantsPracticeName {
		values[PracticeNameMergeKey] = practiceName
	}
	return values, nil
}

// validateMergeFieldValues checks each entry in values against
// mergeFields, mirroring plans.validateAnswers's rigor. Returns a
// non-empty error message on the first invalid entry.
func validateMergeFieldValues(mergeFields []string, values MergeFieldValues) string {
	known := make(map[string]bool, len(mergeFields))
	for _, key := range mergeFields {
		known[key] = true
	}

	for key := range values {
		if !known[key] {
			return "The Contract has no blank named " + key
		}
	}
	return ""
}
