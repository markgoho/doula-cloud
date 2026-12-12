package client

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"sort"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientkey"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/staffauth"
)

// Event is one activity row for this Client (subject_kind 'client',
// ADR-0022): what changed, when, and who did it -- append-only, so this
// is always the row exactly as written. ActorName is the Staff or Client
// actor's display name, joined in for the history screen -- the
// cross-cutting audit expectation ("who did this") needs a name, not a
// bare id a Doula has no way to resolve herself (/staff is
// Owner/Admin-only).
//
// It is always present, and #1150 is why. It used to be nil for a system
// actor and nil again for a Staff member who had since left, and the
// screen filled both in itself -- "DoulaCloud" for the first, "Unknown
// staff" for the second. The first put ADR-0022's own word for the
// product in a second place; the second gave one Practice two words for
// one absence, since every other surface calls her "a former colleague"
// (activity.DepartedStaffName, #887). Both are now resolved once, in the
// one reader every subject-scoped history goes through.
type Event struct {
	EventType    string         `json:"eventType"`
	Diff         jsontext.Value `json:"diff"`
	ActorKind    string         `json:"actorKind"`
	ActorStaffID *string        `json:"actorStaffId,omitempty"`
	ActorName    string         `json:"actorName"`
	CreatedAt    time.Time      `json:"createdAt"`
}

// RequestSummary is one engagement_requests row -- the audit record for
// "this Engagement began because she asked and he agreed" (ADR-0017),
// merged into the same history as her activity rows rather than
// mirrored into one. RequestedByName/DecidedByName are joined in for the
// same reason Event.ActorName is: the pending-request block must name
// who asked, for every Staff role that can read this page, not just the
// Owner/Admin roles that may list /staff.
type RequestSummary struct {
	RequestID       string     `json:"requestId"`
	Kind            string     `json:"kind"`
	DueDate         *string    `json:"dueDate,omitempty"`
	State           string     `json:"state"`
	RequestedBy     string     `json:"requestedBy"`
	RequestedByName string     `json:"requestedByName"`
	RequestedAt     time.Time  `json:"requestedAt"`
	DecidedBy       *string    `json:"decidedBy,omitempty"`
	DecidedByName   *string    `json:"decidedByName,omitempty"`
	DecidedAt       *time.Time `json:"decidedAt,omitempty"`
	Reason          *string    `json:"reason,omitempty"`
	EngagementID    *string    `json:"engagementId,omitempty"`
	// DoulaStaffID and DoulaName are the Doula the asker chose, as
	// engagementrequest.DetailResponse carries them: absent for "No Doula
	// yet", and DoulaName is activity.DepartedStaffName where her staff row
	// no longer reads for this Practice.
	DoulaStaffID *string `json:"doulaStaffId,omitempty"`
	DoulaName    *string `json:"doulaName,omitempty"`
}

// HistoryEntry is one row of a Client's merged history -- her
// activity rows and her engagement_requests rows, interleaved by
// time, newest first. Exactly one of ClientEvent/EngagementRequest is
// set, named by Type.
type HistoryEntry struct {
	Type              string          `json:"type"`
	At                time.Time       `json:"at"`
	ClientEvent       *Event          `json:"clientEvent,omitempty"`
	EngagementRequest *RequestSummary `json:"engagementRequest,omitempty"`
	// FromMergedRecord names the absorbed record this entry was written
	// against, absent for everything written against the surviving record
	// itself (#813).
	//
	// It exists because the two histories are two and may never become
	// one. ADR-0027 seals each Client's diffs under her own key and
	// ADR-0022's activity table is append-only, so re-sealing the
	// absorbed woman's entries under the survivor's key would rewrite
	// rows that may never be rewritten. The screen has to say which
	// record an entry came from rather than presenting one continuous
	// history that never existed -- and after an erasure, which of the
	// two keys the unreadable entry was sealed under.
	FromMergedRecord *string `json:"fromMergedRecord,omitempty"`
}

// MergedRecord is one record absorbed into the Client being read, and
// the plaintext audit of the act that absorbed it (#813): who did it and
// when. Both facts live in columns on clients rather than only in the
// sealed 'merged'/'absorbed' activity diffs, precisely so this answer
// survives the shredding of both data keys -- after an erasure the
// history is unreadable and this still says how the record came to be.
type MergedRecord struct {
	ClientID        string     `json:"clientId"`
	MergedAt        time.Time  `json:"mergedAt"`
	MergedByStaffID *string    `json:"mergedByStaffId,omitempty"`
	MergedByName    *string    `json:"mergedByName,omitempty"`
	ErasedAt        *time.Time `json:"erasedAt,omitempty"`
}

// DetailResponse is a Client's full detail read: her record (both
// layers), her Practice-defined values resolved against the current
// Client Field Template, her Engagements past and present, and her
// merged history.
type DetailResponse struct {
	Record
	ResolvedFields []ResolvedField    `json:"resolvedFields"`
	Engagements    []RecordEngagement `json:"engagements"`
	// CreatedAt is when the record was made (#2754), what "Client since"
	// reads. Absent on a merged record's redirect.
	CreatedAt *time.Time `json:"createdAt,omitempty"`
	// Owed is what she owes across every Engagement, finished ones
	// included. Absent for a contractor Doula (ADR-0008) and on a merged
	// record's redirect.
	Owed *OwedTotal `json:"owed,omitempty"`
	// Requests sets her waiting and refused Engagement Requests apart from
	// the Activity (#2754). Absent on a merged record's redirect.
	Requests *RecordRequests `json:"requests,omitempty"`
	// History is every Activity row and Engagement Request of hers, with the
	// decrypted diffs. Superseded by the paged Activity read
	// (ActivityHandler), which sends which facts changed and never their
	// values; it stays until the screen that reads it has moved.
	History []HistoryEntry `json:"history"`
	// Standing is the record's one named standing (clients.standing,
	// 00171): what a screen reads to decide whether the record can take a
	// write, rather than testing ErasedAt and MergedInto itself. Present
	// on every response, the tombstone's included.
	Standing clientstanding.Standing `json:"standing"`
	// ErasedAt is when this Client's data was erased on her own request
	// (ADR-0027), absent for every Client who has not asked. It is what a
	// screen reads to explain why her record shows a placeholder instead
	// of a name, and why editing her is refused.
	ErasedAt *time.Time `json:"erasedAt,omitempty"`
	// MergedInto is the survivor's id when this row has been absorbed
	// (ADR-0017's amendment tombstone), absent otherwise. It is what
	// tells the detail screen to redirect rather than render -- her own
	// data is still here (activity holds links to this id), but this is
	// no longer the current record of her.
	MergedInto *string `json:"mergedInto,omitempty"`
	// MergedFrom names every record absorbed into this one (#813), in the
	// order they were absorbed. Empty for the ordinary Client, which is
	// almost all of them. A chain resolves into a flat list here: if A
	// was merged into B and B later into C, C reports both, because a
	// woman reading C's screen is looking at all three records' history.
	MergedFrom []MergedRecord `json:"mergedFrom,omitempty"`
	// StripeRedactionEligibleAt is the date Stripe will first allow her
	// transactions to be redacted -- 90 days past the newest invoice on
	// whichever of her Stripe Customers is furthest from eligible.
	// #394's acceptance criterion asks for this state to be visible to
	// the Practice rather than implied, so it is present for as long as
	// the redaction has not succeeded -- including after it has failed,
	// where the date may already be in the past. Absent means done: it
	// ran, or she had no Stripe presence to redact.
	StripeRedactionEligibleAt *time.Time `json:"stripeRedactionEligibleAt,omitempty"`
	// PortalInviteStatus, PortalInviteDelivery and EmailSuppressed are her
	// portal-invite state, the same facts ListItem carries and through the
	// same FetchPortalInviteState (#255). The Clients list stopped showing
	// them on #2022, so her hub is where a Practice reads whether she was
	// invited and whether her address is blocked (#785).
	PortalInviteStatus   *portalinvite.State `json:"portalInviteStatus,omitempty"`
	PortalInviteDelivery *string             `json:"portalInviteDelivery,omitempty"`
	PortalInvite         *PortalInviteDates  `json:"portalInvite,omitempty"`
	EmailSuppressed      bool                `json:"emailSuppressed,omitzero"`
	// ConsultationRequests are the requests that were added as this Client
	// (#3177), each a link to the request's own page where the message and
	// who added it are read. Owner and Admin only, because that page is:
	// a Doula who reads her record is not told they exist.
	ConsultationRequests []LinkedConsultationRequest `json:"consultationRequests,omitempty"`
	// Can is what the reader may do on this record, decided here so a screen
	// decides nothing. Absent on a merged record's redirect.
	Can *RecordCan `json:"can,omitempty"`
}

// RecordCan is the writes the reader may make on a Client record, each the
// rule of the route that takes it: ChangeDetails is EditHandler (any reader
// of a live record), StartWork is engagementrequest.RequestHandler (a live
// record, never a contractor Doula), Join is MergeHandler's open search (a
// live record, Owner or Admin only).
type RecordCan struct {
	ChangeDetails bool `json:"changeDetails"`
	StartWork     bool `json:"startWork"`
	Join          bool `json:"join"`
}

func recordCan(reader staffauth.Reader, standing clientstanding.Standing) *RecordCan {
	canEdit, _ := clientstanding.ActEdit.Check(standing)
	canRequest, _ := clientstanding.ActRequestEngagement.Check(standing)
	canMerge, _ := clientstanding.ActMerge.Check(standing)
	return &RecordCan{
		ChangeDetails: canEdit,
		StartWork:     canRequest && !reader.IsAmbientContractor(),
		Join:          canMerge && reader.IsOwnerOrAdmin(),
	}
}

// LinkedConsultationRequest is one request added as a Client, by id and
// the instant it arrived. Everything else it holds is on its own page.
type LinkedConsultationRequest struct {
	RequestID  string    `json:"requestId"`
	ReceivedAt time.Time `json:"receivedAt"`
}

// listLinkedConsultationRequests reads the requests added as clientID,
// oldest first.
func listLinkedConsultationRequests(ctx context.Context, tx *sql.Tx, clientID string) ([]LinkedConsultationRequest, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT id, received_at FROM consultation_requests WHERE client_id = $1 ORDER BY received_at, id`, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: list linked consultation requests: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var linked []LinkedConsultationRequest
	for rows.Next() {
		var l LinkedConsultationRequest
		if err := rows.Scan(&l.RequestID, &l.ReceivedAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan linked consultation request: %w", err)
		}
		linked = append(linked, l)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate linked consultation requests: %w", err)
	}
	return linked, nil
}

// DetailHandler views one Client's full record. Access follows
// Reader.CanAccessClient, the same rule EditHandler uses -- ADR-0017's
// "edit follows read" is stated the other way round here: read is the
// wider of the two acts, so whatever may edit may certainly read. Must be
// mounted behind staffauth.Middleware.
func DetailHandler() http.Handler {
	return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		rec, ok := requireRecord(w, r, c, c.ClientID)
		if !ok {
			return
		}

		standing, err := clientstanding.Of(r.Context(), c.Tx, c.ClientID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests -- the row was already read by requireRecord
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		mergedInto, err := readMergedInto(r.Context(), c.Tx, c.ClientID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if mergedInto != nil {
			// Absorbed: the screen redirects rather than renders, so
			// nothing past this point (history, resolved fields, erasure
			// state) is worth reading.
			apierr.WriteJSON(w, http.StatusOK, DetailResponse{ID: c.ClientID, Standing: standing, MergedInto: mergedInto})
			return
		}

		engagements, owed, err := RecordEngagements(r.Context(), c.Tx, c.PracticeID, c.ClientID, c.Reader, c.StaffID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		createdAt, err := clientCreatedAt(r.Context(), c.Tx, c.ClientID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		requests, err := recordRequestsFor(r.Context(), c.Tx, c.ClientID, c.Reader)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		mergedFrom, err := listMergedRecords(r.Context(), c.Tx, c.ClientID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		absorbedIDs := make([]string, len(mergedFrom))
		for i, m := range mergedFrom {
			absorbedIDs[i] = m.ClientID
		}

		history, err := mergedHistory(r.Context(), c.Tx, c.PracticeID, c.ClientID, absorbedIDs)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if c.Reader.IsAmbientContractor() {
			if history, err = historyForContractor(r.Context(), c, history); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		resolvedFields, err := resolveFields(r.Context(), c.Tx, c.PracticeID, rec.FieldValues)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		erasedAt, redactionEligibleAt, err := readErasureState(r.Context(), c.Tx, c.ClientID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		portalState, err := FetchPortalInviteState(r.Context(), c.Tx, c.ClientID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		portalStatus, portalDelivery := portalState.Access.Fields()
		portalDates, err := ReadPortalInviteDates(r.Context(), c.Tx, c.ClientID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		out := DetailResponse{
			Record:                    rec,
			ResolvedFields:            resolvedFields,
			Engagements:               engagements,
			CreatedAt:                 &createdAt,
			Owed:                      owed,
			Requests:                  &requests,
			History:                   history,
			Standing:                  standing,
			MergedFrom:                mergedFrom,
			ErasedAt:                  erasedAt,
			StripeRedactionEligibleAt: redactionEligibleAt,
			PortalInviteStatus:        portalStatus,
			PortalInviteDelivery:      portalDelivery,
			PortalInvite:              portalDates,
			EmailSuppressed:           portalState.EmailSuppressed,
			Can:                       recordCan(c.Reader, standing),
		}
		if c.Reader.IsOwnerOrAdmin() {
			out.ConsultationRequests, err = listLinkedConsultationRequests(r.Context(), c.Tx, c.ClientID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		apierr.WriteJSON(w, http.StatusOK, out)
	}, staffauth.Client())
}

// mergedHistory reads clientID's activity and engagement_requests
// rows and interleaves them newest-first by time -- a read concern, not
// a storage one (ADR-0017 deliberately keeps no mirrored row on either
// side).
//
// Since #813 it also reads the activity rows of every record absorbed
// into this one, each labeled with the record it came from. They are
// read one record at a time, and that is not an optimization left
// undone: openDiff unseals a diff under the Client's own key, and the
// absorbed woman's entries are sealed under hers, not the survivor's.
// One query over both subject ids would hand every row to one key and
// render half the history unreadable.
//
// The Engagement Requests need no such treatment: the merge re-pointed
// their client_id at the survivor, so they are already hers to read.
func mergedHistory(ctx context.Context, tx *sql.Tx, practiceID, clientID string, absorbedIDs []string) ([]HistoryEntry, error) {
	events, err := listClientEvents(ctx, tx, practiceID, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	requests, err := listRequestsForClient(ctx, tx, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}

	history := make([]HistoryEntry, 0, len(events)+len(requests))
	for i := range events {
		history = append(history, HistoryEntry{Type: "client_event", At: events[i].CreatedAt, ClientEvent: &events[i]})
	}
	for _, absorbedID := range absorbedIDs {
		absorbedEvents, err := listClientEvents(ctx, tx, practiceID, absorbedID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		for i := range absorbedEvents {
			history = append(history, HistoryEntry{
				Type:             "client_event",
				At:               absorbedEvents[i].CreatedAt,
				ClientEvent:      &absorbedEvents[i],
				FromMergedRecord: &absorbedID,
			})
		}
	}
	for i := range requests {
		history = append(history, HistoryEntry{Type: "engagement_request", At: requests[i].RequestedAt, EngagementRequest: &requests[i]})
	}
	sort.Slice(history, func(i, j int) bool { return history[i].At.After(history[j].At) })
	return history, nil
}

// historyForContractor shapes the merged history the way ActivityHandler
// shapes it for her: only the Engagement Requests on care she is attached
// to, and each event's diff cut down to which facts changed, never their
// before and after values.
func historyForContractor(ctx context.Context, c staffauth.Call, history []HistoryEntry) ([]HistoryEntry, error) {
	out := make([]HistoryEntry, 0, len(history))
	for _, entry := range history {
		if req := entry.EngagementRequest; req != nil {
			reach, err := requestReachable(ctx, c, *req)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return nil, err
			}
			if !reach {
				continue
			}
			unnamed := *req
			unnamed.DoulaStaffID, unnamed.DoulaName = nil, nil
			entry.EngagementRequest = &unnamed
		}
		if ev := entry.ClientEvent; ev != nil {
			shaped := *ev
			shaped.Diff = factsOnly(ev.Diff)
			entry.ClientEvent = &shaped
		}
		out = append(out, entry)
	}
	return out, nil
}

// factsOnly keeps the keys of a diff and drops every value under them, so a
// reader learns which facts changed and nothing of what they changed from or to.
func factsOnly(diff jsontext.Value) jsontext.Value {
	var parsed map[string]jsontext.Value
	if err := json.Unmarshal(diff, &parsed); err != nil || diffIsErased(parsed) {
		return jsontext.Value(unreadableDiff)
	}
	facts := make(map[string]bool, len(parsed))
	for key := range parsed {
		facts[key] = true
	}
	out, err := json.Marshal(facts)
	if err != nil {
		// coverage:ignore reason: a map of strings to bool always marshals
		return jsontext.Value(unreadableDiff)
	}
	return out
}

// listMergedRecords reads every record absorbed into clientID (#813),
// nearest first, flattening a chain: a record merged into a record that
// was later merged into this one is reported here too, because its
// history is part of what this screen now shows.
//
// It reads the plaintext audit columns rather than the sealed activity
// diffs. That is the point of those columns existing: after an erasure
// shreds both keys, "who merged this, and when" still has an answer
// while nothing about either woman does.
func listMergedRecords(ctx context.Context, tx *sql.Tx, clientID string) ([]MergedRecord, error) {
	rows, err := tx.QueryContext(ctx,
		absorbedChainCTE+
			`SELECT c.id, c.merged_at, c.merged_by_staff_id, s.name, c.erased_at
		   FROM absorbed a
		   JOIN clients c ON c.id = a.id
		   LEFT JOIN staff s ON s.id = c.merged_by_staff_id
		  ORDER BY a.depth, c.merged_at`,
		clientID,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: list merged records: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var merged []MergedRecord
	for rows.Next() {
		var m MergedRecord
		var staffID, staffName sql.NullString
		var erasedAt sql.NullTime
		if err := rows.Scan(&m.ClientID, &m.MergedAt, &staffID, &staffName, &erasedAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan merged record: %w", err)
		}
		if staffID.Valid {
			m.MergedByStaffID = &staffID.String
		}
		if staffName.Valid {
			m.MergedByName = &staffName.String
		}
		if erasedAt.Valid {
			m.ErasedAt = &erasedAt.Time
		}
		merged = append(merged, m)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate merged records: %w", err)
	}
	return merged, nil
}

// eventProjection is this package's own half of a subject-scoped
// activity row (#1150): the sealed diff, and the acting Staff member's
// id, which this screen links by. Everything else -- the Practice and
// subject scoping, the ordering, and the actor's resolved name -- is
// activitypage's.
//
// The builder does nothing but copy. Unsealing a diff reads her key,
// which is a second query on the same transaction, and a builder runs
// while the result set is still open; listClientEvents unseals after the
// reader has returned, for exactly that reason.
var eventProjection = activitypage.Projection[Event]{
	Columns: []string{"a.diff", "a.actor_staff_id"},
	Row: func() ([]any, func(activitypage.Row) Event) {
		var diff []byte
		var actorStaffID sql.NullString
		return []any{&diff, &actorStaffID}, func(r activitypage.Row) Event {
			e := Event{
				EventType: r.Action,
				Diff:      diff,
				ActorKind: r.ActorKind,
				ActorName: r.ActorName,
				CreatedAt: r.CreatedAt,
			}
			if actorStaffID.Valid {
				e.ActorStaffID = &actorStaffID.String
			}
			return e
		}
	},
}

// listClientEvents reads every one of clientID's own activity rows.
//
// It is the one reader in the codebase that asks activitypage for an
// unpaginated page, and that is the behavior it has always had: a
// Client's detail screen shows her whole record at once, interleaved
// with her Engagement Requests, and there is no cursor on that screen to
// resume from. #1150 left it that way rather than quietly paginating a
// history a Practice reads end to end.
//
// Two things it did not do before #1150 and does now: it filters
// practice_id in the app layer as well as relying on
// activity_practice_visibility (00051), the way every other subject
// reader already did, so a bug in either alone cannot reach another
// Practice's rows; and a departed Staff actor reads as
// activity.DepartedStaffName rather than as a null the screen printed as
// "Unknown staff" -- a second word for an absence the rest of the
// product calls "a former colleague".
func listClientEvents(ctx context.Context, tx *sql.Tx, practiceID, clientID string) ([]Event, error) {
	page, err := activitypage.List(ctx, tx, activitypage.Query{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectClient,
		SubjectID:   clientID,
		PageSize:    activitypage.Unbounded,
	}, eventProjection)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: list client events: %w", err)
	}

	// Unsealing runs after the reader has closed its rows, never inside
	// the loop: opening a diff reads her key, and a second query on the
	// same transaction while a result set is still open deadlocks on the
	// connection.
	events := page.Items
	for i := range events {
		events[i].Diff = openDiff(ctx, tx, clientID, events[i].Diff)
	}
	return events, nil
}

// readErasureState reads the two dates the detail screen needs to
// explain an erased Client: when she was erased, and -- while any part
// of the Stripe redaction has not succeeded -- when Stripe will first
// allow it.
//
// Three things about that second date, each of which was got wrong once:
//
//   - It reads redactable_after, not next_attempt_at. next_attempt_at is
//     scheduling and a retry rewrites it (outbox.MarkFailed), so showing
//     it turns "redactable after March" into a five-minute retry stamp.
//     redactable_after is written once at enqueue time and never moves.
//   - It includes dead-lettered rows, not only pending ones. A redaction
//     that failed is precisely what a Practice must still be able to
//     see; filtering it out makes a failure look like a completion.
//     Stripe's Redaction Jobs API is not enabled on this account
//     (ADR-0027), so today that is the normal path, not the rare one.
//   - It takes the maximum across her Customers, because each has its
//     own eligibility date and the Stripe half is done when the last of
//     them is.
//
// Absent means done: every redaction row succeeded, or she has no Stripe
// presence at all.
func readErasureState(ctx context.Context, tx *sql.Tx, clientID string) (erasedAt, redactionEligibleAt *time.Time, err error) {
	var erased, eligible sql.NullTime
	// The outbox is read over her surviving record AND every record
	// merged into it (#813). A merge cannot move client_stripe_customers
	// -- 00076 grants no UPDATE on that table -- so an absorbed record's
	// Customers are erased under the absorbed record's own client_id, and
	// a subquery keyed on the survivor alone would report the Stripe half
	// finished while one of those redactions was still scheduled. Erase's
	// own ErasureResponse already folds both, so this is the read
	// agreeing with the write.
	err = tx.QueryRowContext(ctx,
		`WITH RECURSIVE hers AS (
		     SELECT $1::uuid AS id
		     UNION ALL
		     SELECT c.id FROM clients c JOIN hers h ON c.merged_into = h.id
		 )
		 SELECT c.erased_at,
		        (SELECT max(o.redactable_after) FROM client_erasure_outbox o
		          WHERE o.client_id IN (SELECT id FROM hers) AND o.redactable_after IS NOT NULL
		            AND o.status <> 'sent')
		 FROM clients c WHERE c.id = $1`,
		clientID,
	).Scan(&erased, &eligible)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- the row was already read by fetchRecord above
		return nil, nil, fmt.Errorf("client: read erasure state: %w", err)
	}
	if erased.Valid {
		erasedAt = &erased.Time
	}
	if eligible.Valid {
		redactionEligibleAt = &eligible.Time
	}
	return erasedAt, redactionEligibleAt, nil
}

// unreadableDiff is what a sealed diff renders as once the Client's key
// has been destroyed -- ADR-0027's crypto-shredding, seen from the read
// side. It is deliberately a value the screen can render rather than an
// error the request fails on: the entry is still a true record that
// something happened, on that date, by that person, and only *what*
// changed is gone.
const unreadableDiff = `{"erased":true}`

// openDiff turns whatever is stored in activity.diff into what a reader
// should see. Three cases, in the order they are met:
//
//   - a plaintext diff, written before #394 -- activity is append-only,
//     so those rows were never converted and are returned as they are;
//   - a sealed diff whose key still exists -- opened;
//   - a sealed diff whose key is gone -- unreadableDiff.
//
// Any other failure to open (a corrupted envelope, a truncated
// ciphertext) lands in the same place rather than failing the read: the
// screen's honest answer to "what changed here?" in that case is the
// same as after erasure -- it cannot be read.
func openDiff(ctx context.Context, tx *sql.Tx, clientID string, stored []byte) jsontext.Value {
	if !clientkey.IsSealed(stored) {
		return stored
	}
	opened, err := clientkey.Open(ctx, tx, clientID, stored)
	if err != nil {
		return jsontext.Value(unreadableDiff)
	}
	return opened
}

func listRequestsForClient(ctx context.Context, tx *sql.Tx, clientID string) ([]RequestSummary, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT r.id, r.kind::text, r.due_date::text, r.state::text, r.requested_by, rs.name, r.requested_at,
		        r.decided_by, ds.name, r.decided_at, r.reason, r.engagement_id,
		        r.doula_staff_id, dl.name
		 FROM engagement_requests r
		 JOIN staff rs ON rs.id = r.requested_by
		 LEFT JOIN staff ds ON ds.id = r.decided_by
		 LEFT JOIN staff dl ON dl.id = r.doula_staff_id
		 WHERE r.client_id = $1 ORDER BY r.requested_at`,
		clientID,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: list requests for client: %w", err)
	}
	defer func() { _ = rows.Close() }()

	requests := []RequestSummary{}
	for rows.Next() {
		var req RequestSummary
		var dueDate, decidedBy, decidedByName, reason, engagementID, doulaStaffID, doulaName sql.NullString
		var decidedAt sql.NullTime
		if err := rows.Scan(&req.RequestID, &req.Kind, &dueDate, &req.State, &req.RequestedBy, &req.RequestedByName, &req.RequestedAt,
			&decidedBy, &decidedByName, &decidedAt, &reason, &engagementID, &doulaStaffID, &doulaName); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan request: %w", err)
		}
		if dueDate.Valid {
			req.DueDate = &dueDate.String
		}
		if decidedBy.Valid {
			req.DecidedBy = &decidedBy.String
		}
		if decidedByName.Valid {
			req.DecidedByName = &decidedByName.String
		}
		if decidedAt.Valid {
			req.DecidedAt = &decidedAt.Time
		}
		if reason.Valid {
			req.Reason = &reason.String
		}
		if engagementID.Valid {
			req.EngagementID = &engagementID.String
		}
		if doulaStaffID.Valid {
			req.DoulaStaffID = &doulaStaffID.String
			name := activity.DepartedStaffName
			if doulaName.Valid {
				name = doulaName.String
			}
			req.DoulaName = &name
		}
		requests = append(requests, req)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate requests: %w", err)
	}
	return requests, nil
}
