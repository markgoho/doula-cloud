package engagement

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitygate"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/staffauth"
)

// activityPageSize is the fixed number of activity rows one page carries,
// matching visit.pageSize's reasoning.
const activityPageSize = 30

// ActivityEntry is one row of an Engagement's activity ledger (ADR-0022):
// what happened, the diff, who did it, and when. ActorName is always
// populated, never a bare id a reader has to resolve itself --
// "DoulaCloud" for a system actor (ADR-0022: never "System"), the acting Staff
// member's name, or the acting Client's preferred name.
type ActivityEntry struct {
	Action    string         `json:"action"`
	Diff      jsontext.Value `json:"diff,omitzero"`
	ActorKind string         `json:"actorKind"`
	ActorName string         `json:"actorName"`
	// ActorStaffID is the acting Staff member's id, absent for a Client or
	// DoulaCloud, so a screen can say "You" for the one reading.
	ActorStaffID string `json:"actorStaffId,omitempty"`
	// Detail is one sentence describing what the diff says, already in
	// people's names -- present only for an action that has something
	// to add beyond its own name, absent for every other one, so a
	// reader falls back to the generic description it renders today.
	// Today only visit_reassigned carries it (#887).
	Detail    string    `json:"detail,omitempty"`
	CreatedAt time.Time `json:"createdAt"`

	// ID, Group and Opens are #3623's: the entry's own id, its kind of work,
	// and what it opens for this reader, absent when it opens nothing.
	ID    string              `json:"id"`
	Group string              `json:"group"`
	Opens *activitypage.Opens `json:"opens,omitempty"`
}

// Opener decides what each entry on a page opens for reader:
// activityopen.Resolve, given at Mount, since that package reads this one.
type Opener func(ctx context.Context, tx *sql.Tx, reader staffauth.Reader, entries []activitypage.OpenEntry) ([]activitypage.Said, error)

// WithOpener gives the ledger what decides what its entries open.
func WithOpener(o Opener) Option {
	return func(m *mountOptions) { m.opener = o }
}

func (o Opener) open(ctx context.Context, tx *sql.Tx, reader staffauth.Reader, engagementID string, items []ActivityEntry) error {
	if o == nil {
		// coverage:ignore reason: every mount passes WithOpener; a nil opener leaves entries opening nothing
		return nil
	}
	entries := make([]activitypage.OpenEntry, len(items))
	for i, item := range items {
		entries[i] = activitypage.OpenEntry{SubjectKind: activity.SubjectEngagement, SubjectID: engagementID, Action: item.Action, Diff: item.Diff}
	}
	said, err := o(ctx, tx, reader, entries)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("engagement: resolve what entries open: %w", err)
	}
	for i := range items {
		items[i].Opens = said[i].Opens
	}
	return nil
}

// ActivityListResponse is docs/api-design.md section 4's envelope.
type ActivityListResponse struct {
	Items      []ActivityEntry `json:"items"`
	NextCursor *string         `json:"nextCursor,omitempty"`
	HasMore    bool            `json:"hasMore"`
}

// moneyActions is activitygate.RestrictedActions(SubjectEngagement) read
// from that single source of truth rather than hand-copied, so the write
// side's action names and this read filter can't drift apart. It reaches
// the query as bound parameters (activitypage.Query's own doc comment),
// so it is a list of names here and never a fragment of SQL.
var moneyActions = activitygate.RestrictedActions(activity.SubjectEngagement)

// ListActivityHandler lists an Engagement's activity entries, most recent
// first, cursor-paginated -- ADR-0022's ledger, read through the shared
// activitygate.CanAccessSubject gate (#485), which reuses the same
// reader.CanAccessEngagement check visit.ListHandler and DetailHandler
// apply: 404s a contractor with no open, granted attachment exactly as
// they do. The money filter beneath that gate is ADR-0008's read table as
// amended by #282, via activitygate.Bypasses/RestrictedActions: Owner,
// Admin and an employed Doula see every entry; only a contractor never
// sees the Practice's Contract price (contract_priced,
// contract_amount_overridden, contract_amount_repriced) or an
// Invoice/payment entry -- the Contract entity's own lifecycle
// (contract_created, contract_sent, contract_signed, contract_voided,
// contract_void_requested, contract_void_declined) carries no price and
// reaches her the same as anyone else (#972). Applied as a SQL predicate
// so no row it excludes ever leaves the database. Must be mounted behind
// staffauth.Middleware.
//
// #3623: each entry carries its id and group, and what it opens for this
// reader when Mount was given an Opener.
func ListActivityHandler(opener Opener) apierr.Endpoint[ActivityListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ActivityListResponse], r *http.Request, c staffauth.Call) {
		canAccess, err := activitygate.CanAccessSubject(r.Context(), c.Tx, c.Reader, activity.SubjectEngagement, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !canAccess {
			apierr.WriteError(w, "engagement not found", http.StatusNotFound)
			return
		}
		moneyGate := activitygate.Bypasses(c.Reader)

		after, ok := pagecursor.FromQuery(w, r, pagecursor.Decode, "invalid cursor")
		if !ok {
			return
		}

		included, ok := parseActivityKind(w, r)
		if !ok {
			return
		}

		page, err := listEngagementActivity(r.Context(), c.Tx, c.PracticeID, c.EngagementID, moneyGate, included, after)
		if err == nil {
			err = opener.open(r.Context(), c.Tx, c.Reader, c.EngagementID, page.Items)
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		apierr.WriteJSON(w, http.StatusOK, ActivityListResponse{
			Items:      page.Items,
			NextCursor: page.NextCursor,
			HasMore:    page.HasMore,
		})
	}, staffauth.EngagementID())
}

// activityProjection is this package's own half of a subject-scoped
// activity row (#1150): the diff ADR-0022's ledger is built around, and
// the two staff names a visit_reassigned entry's sentence needs.
// activitypage owns everything else -- the Practice and subject scoping,
// the newest-first (created_at, id) cursor, the sentinel row, the page
// trim, and the actor's own resolved name, which used to be spelled
// here and rendered a departed colleague as an empty cell.
//
// The two staff joins resolve a visit_reassigned entry's two ids to
// names the same way the shared actor join resolves actor_staff_id,
// keyed on activity's own DiffKeyAssignedStaffID* constants so the write
// side names those keys once (#887). Neither the joins nor the columns
// are request input: every interpolated value is a compile-time constant
// this package itself wrote.
var activityProjection = activitypage.Projection[ActivityEntry]{
	Joins: []string{
		fmt.Sprintf(`LEFT JOIN staff before_staff ON before_staff.id = (a.diff ->> '%s')::uuid`, activity.DiffKeyAssignedStaffIDBefore), //nolint:gosec // a package-internal constant, not request input
		// One join resolves the person an entry leaves in place: the Doula
		// a visit_reassigned entry moved the Visit to, or the Doula a
		// doula_attached entry put on the Engagement (#1596). No diff
		// carries both keys, so the COALESCE never has to choose. It is
		// one join and not a third, because each join to staff inlines
		// that table's RLS policies again, and a third took this query
		// past jit_above_cost (measured: 115761 against 100000) -- the
		// cliff TestListEngagementActivityQuery_StaysOffTheJITCliff guards.
		fmt.Sprintf(`LEFT JOIN staff after_staff  ON after_staff.id  = COALESCE(a.diff ->> '%s', a.diff ->> '%s')::uuid`, //nolint:gosec // package-internal constants, not request input
			activity.DiffKeyAssignedStaffIDAfter, activity.DiffKeyAttachedStaffID),
	},
	Columns: []string{
		"a.diff", "before_staff.name", "after_staff.name", "a.actor_staff_id::text",
		// The reason a Superbill was voided with, read from the Superbill while it
		// holds one: it is free text, so the diff never carries it and Erasure
		// blanks it from the row.
		`(SELECT sb.void_reason FROM superbills sb WHERE a.action = 'superbill_voided' AND sb.id = (a.diff ->> 'superbillId')::uuid)`,
	},
	Row: func() ([]any, func(activitypage.Row) ActivityEntry) {
		var diff []byte
		var beforeStaffName, afterStaffName, actorStaffID, voidReason sql.NullString
		return []any{&diff, &beforeStaffName, &afterStaffName, &actorStaffID, &voidReason}, func(r activitypage.Row) ActivityEntry {
			detail := entryDetail(r.Action, diff, beforeStaffName, afterStaffName)
			if voidReason.Valid {
				detail = voidedSuperbillDetail(diff, voidReason.String)
			}
			return ActivityEntry{
				Action:       r.Action,
				Diff:         diff,
				ActorKind:    r.ActorKind,
				ActorName:    r.ActorName,
				ActorStaffID: actorStaffID.String,
				Detail:       detail,
				ID:           r.ID,
				Group:        groupOf(r.Action),
				CreatedAt:    r.CreatedAt,
			}
		}
	},
}

// activityQuery is the page this handler asks for, given who is reading.
//
// moneyGate is ADR-0008's read table as amended by #282: an Owner, an
// Admin or an employed Doula sees every entry, so that query carries no
// exclusion predicate at all; only a contractor's does. Before #1150 the
// gate was a bool parameter and one query text served both, so the
// predicate sat in the plan even for the readers it never excludes
// anything from. Two texts, each built from this package's own
// constants, are the same filter stated once per audience -- and the
// contractor's is the heavier plan, which is the one the JIT canary
// beside this file now explains.
//
// included is the actions of the ?kind= the reader chose (#2755), or nil
// for every kind. It is ANDed with the money exclusion, so a contractor
// who asks for "money" reads the Contract entries and nothing priced.
func activityQuery(practiceID, engagementID string, moneyGate bool, included []string, after *pagecursor.Cursor) activitypage.Query {
	q := activitypage.Query{
		PracticeID:      practiceID,
		SubjectKind:     activity.SubjectEngagement,
		SubjectID:       engagementID,
		IncludedActions: included,
		After:           after,
		PageSize:        activityPageSize,
	}
	if !moneyGate {
		q.ExcludedActions = moneyActions
	}
	return q
}

// listEngagementActivity reads one page of engagementID's activity
// through the shared subject reader, filtered by practiceID (on top of
// the RLS scoping staffauth.Middleware already set up on tx -- the app
// layer's own filter, so a bug in either alone can't leak rows) and
// subject_kind = 'engagement'. Every row comes back with the actor's
// name already resolved, never a bare id a reader has to look up itself.
func listEngagementActivity(ctx context.Context, tx *sql.Tx, practiceID, engagementID string, moneyGate bool, included []string, after *pagecursor.Cursor) (activitypage.Page[ActivityEntry], error) {
	page, err := activitypage.List(ctx, tx, activityQuery(practiceID, engagementID, moneyGate, included, after), activityProjection)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return activitypage.Page[ActivityEntry]{}, fmt.Errorf("engagement: list activity: %w", err)
	}
	if err := openSealedEntries(ctx, tx, engagementID, page.Items); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return activitypage.Page[ActivityEntry]{}, err
	}
	return page, nil
}

// entryDetail picks the one-sentence Detail an entry carries, if any.
// A few actions have something to add beyond their own name.
func entryDetail(action string, diff []byte, before, after sql.NullString) string {
	switch action {
	case string(activity.ActionPaymentRefunded):
		return refundDetail(diff)
	case string(activity.ActionDoulaAttached):
		return attachmentDetail(after)
	case string(activity.ActionDoulaTakenOff):
		return "Doula removed: " + staffDisplayName(after)
	case string(activity.ActionOfferSent):
		if !after.Valid {
			return ""
		}
		return "Offer sent to " + after.String
	case string(activity.ActionContractorFeePaid):
		return "Fee paid to " + staffDisplayName(after)
	case string(activity.ActionContractorFeePaymentReversed):
		return "Fee payment removed for " + staffDisplayName(after)
	case string(activity.ActionOnCallNarrowingChanged):
		return narrowingDetail(diff, after)
	case string(activity.ActionInvoicePaymentFailed):
		return paymentMethodDetail("Tried to pay by ", diff)
	case string(activity.ActionInvoicePaymentProcessing):
		return paymentMethodDetail("Paying by ", diff)
	case string(activity.ActionInvoiceWrittenOff):
		return writtenOffDetail(diff)
	case string(activity.ActionInvoiceVoided):
		return voidedDetail(diff)
	case string(activity.ActionInvoiceNoticeSent):
		return invoiceNoticeDetail(diff)
	case string(activity.ActionInvoiceMedicaidOverride):
		return medicaidOverrideDetail(diff)
	}
	return reassignmentDetail(action, before, after)
}

// narrowingDetail says which Doula an on_call_narrowing_changed entry
// concerns and the days she is on call for now (#2991), so two such entries
// on one Engagement can be told apart. The days are the ones the diff's
// "after" holds, both ends inclusive; none at all is the whole window.
func narrowingDetail(diff []byte, doula sql.NullString) string {
	var fields struct {
		After struct {
			From *string `json:"from"`
			To   *string `json:"to"`
		} `json:"after"`
	}
	if err := json.Unmarshal(diff, &fields); err != nil {
		return ""
	}
	days := "the whole window"
	from, to := narrowingDay(fields.After.From), narrowingDay(fields.After.To)
	switch {
	case from != "" && to != "":
		days = from + " to " + to
	case from != "":
		days = "from " + from
	case to != "":
		days = "through " + to
	}
	return "Doulas on call changed: " + staffDisplayName(doula) + ", " + days
}

// narrowingDay writes a stored calendar day as "Jan 2, 2006", or "" where
// none is stored or it is not a day.
func narrowingDay(day *string) string {
	if day == nil {
		return ""
	}
	parsed, err := time.Parse(time.DateOnly, *day)
	if err != nil {
		return ""
	}
	return parsed.Format("Jan 2, 2006")
}

// attachmentDetail says which Doula a doula_attached entry put on the
// Engagement (#1596). The Who column beside it already names the person
// who decided it and the When column the instant, so the three together
// answer "who attached the Doula, and when". Where one person is both --
// a solo Owner who started her own work -- her name is in both columns,
// which is the true record: she put herself on it. The name comes last,
// so a Doula who has since left ("a former colleague") never opens the
// sentence in lower case.
func attachmentDetail(attached sql.NullString) string {
	return "Doula added: " + staffDisplayName(attached)
}

// refundDetail says where a Refund came from when nobody in DoulaCloud
// issued it (#1009). A Refund a Practice issues from her own Stripe
// Dashboard reaches the log through the Connect webhook, recorded by
// DoulaCloud -- ADR-0022's third actor, whose Who column reads
// "DoulaCloud". Left at the generic "Payment refunded", that row would read as
// DoulaCloud having returned her Client's money on its own; this
// sentence says what actually happened. A Refund an Owner or Admin issued
// here names her in the Who column already and gets no sentence.
func refundDetail(diff []byte) string {
	var fields struct {
		Origin string `json:"origin"`
	}
	if err := json.Unmarshal(diff, &fields); err != nil || fields.Origin != activity.OriginStripeDashboard {
		return ""
	}
	return "Payment refunded from the Practice's Stripe Dashboard"
}

// paymentMethodNames is Stripe's payment method type in the words a
// Practice uses for it (#2224). A type not named here gets no sentence
// rather than Stripe's identifier.
var paymentMethodNames = map[string]string{
	"card":            "card",
	"us_bank_account": "bank account",
	"cashapp":         "Cash App Pay",
	"klarna":          "Klarna",
	"affirm":          "Affirm",
	"link":            "Link",
	"amazon_pay":      "Amazon Pay",
}

// paymentMethodDetail says which method a payment used, after lead: a
// failed attempt's (#2224), so "what happened to this Invoice?" names it
// -- a card declined at once reads differently from a bank debit that
// bounced days later -- and a payment on its way (#2225), so one that
// will take days reads as a bank payment.
func paymentMethodDetail(lead string, diff []byte) string {
	var fields map[string]string
	if err := json.Unmarshal(diff, &fields); err != nil {
		return ""
	}
	name, ok := paymentMethodNames[fields[activity.DiffKeyPaymentMethodType]]
	if !ok {
		return ""
	}
	return lead + name
}

// invoiceNoticeDetail says which of the two mails an invoice_notice_sent
// entry records (#3427).
func invoiceNoticeDetail(diff []byte) string {
	var fields map[string]string
	if err := json.Unmarshal(diff, &fields); err != nil {
		return ""
	}
	switch fields["notice"] {
	case "raised":
		return "New Invoice"
	case "payment_received":
		return "Payment received"
	}
	return ""
}

// medicaidOverrideDetail names the service an Owner stated Medicaid does not
// cover when she let an Invoice onto a Medicaid Engagement (#3478).
func medicaidOverrideDetail(diff []byte) string {
	var fields map[string]string
	if err := json.Unmarshal(diff, &fields); err != nil || fields["service"] == "" {
		return ""
	}
	return "Not covered by Medicaid: " + fields["service"]
}

// writtenOffDetail says an Invoice was marked uncollectible in the
// Practice's own Stripe account (#2224). Its Who column reads
// "DoulaCloud", which alone would read as DoulaCloud giving up on the
// money; refundDetail's reason. One an Owner or Admin wrote off here
// names her in the Who column already and gets no sentence.
func writtenOffDetail(diff []byte) string {
	return stripeAccountDetail(diff, "Marked as uncollectible in the Practice's Stripe account")
}

// voidedDetail says an Invoice was voided in the Practice's own Stripe
// account (invoice.voided), for writtenOffDetail's reason. One an Owner
// or Admin voided here names her in the Who column and gets no sentence.
func voidedDetail(diff []byte) string {
	return stripeAccountDetail(diff, "Voided in the Practice's Stripe account")
}

// stripeAccountDetail is sentence when diff's origin is the Practice's
// Stripe Dashboard, and nothing otherwise.
func stripeAccountDetail(diff []byte, sentence string) string {
	var fields struct {
		Origin string `json:"origin"`
	}
	if err := json.Unmarshal(diff, &fields); err != nil || fields.Origin != activity.OriginStripeDashboard {
		return ""
	}
	return sentence
}

// voidedSuperbillDetail is the sentence a voided Superbill's entry reads as
// while the Superbill still holds its reason: a detail replaces the row's
// phrase, so it names the Superbill by its reference and says why.
func voidedSuperbillDetail(diff []byte, reason string) string {
	var fields struct {
		Reference string `json:"reference"`
	}
	_ = json.Unmarshal(diff, &fields)
	return "Superbill " + fields.Reference + " voided: " + reason
}

// reassignmentDetail renders a visit_reassigned entry as the move it
// records, in the two people's names -- the ids in the diff resolved by
// the query's own LEFT JOINs, the same way actorName is resolved, so no
// reader has to look either of them up. Every other action returns "",
// which the JSON omits: those entries render through the generic
// description the app already gives them.
func reassignmentDetail(action string, before, after sql.NullString) string {
	if action != string(activity.ActionVisitReassigned) {
		return ""
	}
	return fmt.Sprintf("Visit reassigned from %s to %s", staffDisplayName(before), staffDisplayName(after))
}

func staffDisplayName(name sql.NullString) string {
	if !name.Valid {
		return activity.DepartedStaffName
	}
	return name.String
}
