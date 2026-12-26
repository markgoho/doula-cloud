package client

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientfieldtemplate"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/staffauth"
)

const recordActivityPageSize = 30

const (
	factGivenName   = "givenName"
	factDateOfBirth = "dateOfBirth"
	fromJoined      = string(MergeFromJoined)
)

const requestEntryPrefix = "r:"

const maxUUID = "ffffffff-ffff-ffff-ffff-ffffffffffff"

var changeKeys = []string{
	factGivenName, "familyName", "preferredName", factDateOfBirth, "email", "phone",
	"addressLine1", "addressLine2", "addressLocality", "addressRegion", "addressPostalCode",
}

const questionNoLongerAsked = "A question this Practice no longer asks"

// RecordActivityRequest is the request half of an Activity entry.
type RecordActivityRequest struct {
	RequestID     string              `json:"requestId"`
	Kind          engagementkind.Kind `json:"kind"`
	State         string              `json:"state"`
	DecidedByName *string             `json:"decidedByName,omitempty"`
	Reason        *string             `json:"reason,omitempty"`
	EngagementID  *string             `json:"engagementId,omitempty"`
}

// RecordActivityEntry is one line of a Client's Activity: which facts changed, never their values.
// Added and AddedQuestions are the subset of Changed and ChangedQuestions that were blank before.
// Removed and RemovedQuestions are the subset that the save left blank.
// Moved is what a join moved onto the kept record.
// NotedOn is the one value shown: the day a consent to telehealth was first written down.
type RecordActivityEntry struct {
	ID               string                 `json:"id"`
	At               time.Time              `json:"at"`
	Event            string                 `json:"event"`
	ActorName        string                 `json:"actorName"`
	ActorKind        string                 `json:"actorKind"`
	ActorStaffID     string                 `json:"actorStaffId,omitempty"`
	Changed          []string               `json:"changed,omitempty"`
	Added            []string               `json:"added,omitempty"`
	Removed          []string               `json:"removed,omitempty"`
	ChangedQuestions []string               `json:"changedQuestions,omitempty"`
	AddedQuestions   []string               `json:"addedQuestions,omitempty"`
	RemovedQuestions []string               `json:"removedQuestions,omitempty"`
	Moved            *movedCounts           `json:"moved,omitzero"`
	NotedOn          string                 `json:"notedOn,omitempty"`
	Unreadable       bool                   `json:"unreadable,omitzero"`
	FromMergedRecord *string                `json:"fromMergedRecord,omitempty"`
	Request          *RecordActivityRequest `json:"request,omitzero"`
}

// RecordActivityPage is one page of the Activity read.
type RecordActivityPage struct {
	Items      []RecordActivityEntry `json:"items"`
	NextCursor *string               `json:"nextCursor,omitempty"`
	HasMore    bool                  `json:"hasMore"`
}

// ActivityHandler reads a Client's Activity, thirty entries a page.
func ActivityHandler() apierr.Endpoint[RecordActivityPage] {
	return staffauth.HandlerOf(func(w apierr.Reply[RecordActivityPage], r *http.Request, c staffauth.Call) {
		after, ok := pagecursor.FromQuery(w, r, decodeActivityCursor, pagecursor.MsgInvalidCursor)
		if !ok {
			return
		}
		page, err := readRecordActivity(r.Context(), c, after)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, page)
	}, staffauth.Client())
}

func decodeActivityCursor(s string) (pagecursor.Cursor, error) {
	cur, err := pagecursor.Decode(s)
	if err != nil {
		return cur, fmt.Errorf("client: activity cursor: %w", err)
	}
	if !strings.HasPrefix(cur.ID, requestEntryPrefix) {
		if _, err := uuid.Parse(cur.ID); err != nil {
			return cur, fmt.Errorf("client: activity cursor: %w", err)
		}
	}
	return cur, nil
}

func entryBefore(at time.Time, id string, after *pagecursor.Cursor) bool {
	if after == nil {
		return true
	}
	if !at.Equal(after.At) {
		return at.Before(after.At)
	}
	return id < after.ID
}

func readRecordActivity(ctx context.Context, c staffauth.Call, after *pagecursor.Cursor) (RecordActivityPage, error) {
	merged, err := listMergedRecords(ctx, c.Tx, c.ClientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return RecordActivityPage{}, err
	}
	subjects := []string{c.ClientID}
	for _, m := range merged {
		subjects = append(subjects, m.ClientID)
	}

	items, err := readActivityRows(ctx, c, subjects, after)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return RecordActivityPage{}, err
	}
	requestEntries, err := readRequestEntries(ctx, c, after)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return RecordActivityPage{}, err
	}
	items = append(items, requestEntries...)
	slices.SortFunc(items, func(a, b RecordActivityEntry) int {
		if !a.At.Equal(b.At) {
			return b.At.Compare(a.At)
		}
		return strings.Compare(b.ID, a.ID)
	})

	page := RecordActivityPage{Items: items}
	if len(items) > recordActivityPageSize {
		page.Items = items[:recordActivityPageSize]
		page.HasMore = true
		last := page.Items[len(page.Items)-1]
		next := pagecursor.Encode(last.At, last.ID)
		page.NextCursor = &next
	}
	return page, nil
}

type activityRow struct {
	entry RecordActivityEntry
	diff  []byte
	owner string
}

func readActivityRows(ctx context.Context, c staffauth.Call, subjects []string, after *pagecursor.Cursor) ([]RecordActivityEntry, error) {
	args := []any{c.PracticeID, activity.SubjectClient, subjects}
	where := ""
	if after != nil {
		at, id := after.At, after.ID
		if strings.HasPrefix(id, requestEntryPrefix) {
			at, id = at.Add(time.Microsecond), maxUUID
		}
		args = append(args, at, id)
		where = ` AND (a.created_at, a.id) < ($4, $5::uuid)`
	}
	args = append(args, recordActivityPageSize+1)
	query := "SELECT a.id, a.subject_id, a.action, a.actor_kind::text, " + activitypage.SharedActorJoin.Columns + ", a.created_at, a.diff, a.actor_staff_id::text " + //nolint:gosec // the interpolated text is this function's own constants and numeric placeholder indices; every value is bound
		"FROM activity a " + activitypage.SharedActorJoin.Joins + " " +
		"WHERE a.practice_id = $1 AND a.subject_kind = $2 AND a.subject_id = ANY($3::uuid[])" + where + " " +
		"ORDER BY a.created_at DESC, a.id DESC LIMIT $" + fmt.Sprint(len(args))
	rows, err := c.Tx.QueryContext(ctx, query, args...) //nolint:gosec // query is assembled above from constants and one numeric placeholder index
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read activity: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var read []activityRow
	for rows.Next() {
		var row activityRow
		var subjectID, action, actorKind string
		var staffName, clientGiven, clientPreferred, clientFamily, operatorName, actorStaffID sql.NullString
		if err := rows.Scan(&row.entry.ID, &subjectID, &action, &actorKind, &staffName, &clientGiven, &clientPreferred, &clientFamily, &operatorName, &row.entry.At, &row.diff, &actorStaffID); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan activity: %w", err)
		}
		row.entry.Event = eventName(action)
		row.entry.ActorKind = actorKind
		row.entry.ActorStaffID = actorStaffID.String
		row.entry.ActorName = activitypage.ActorName(actorKind, staffName, clientGiven, clientPreferred, clientFamily, operatorName, activitypage.ActorFirstName)
		row.owner = subjectID
		if subjectID != c.ClientID {
			row.entry.FromMergedRecord = &subjectID
		}
		read = append(read, row)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate activity: %w", err)
	}
	_ = rows.Close()

	fields, err := clientfieldtemplate.FetchFields(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: fetch field template: %w", err)
	}
	labels, headers := map[string]string{}, map[string]bool{}
	for _, f := range fields {
		labels[f.ID] = f.Label
		headers[f.ID] = f.Type == "section_header"
	}
	entries := make([]RecordActivityEntry, 0, len(read))
	for _, row := range read {
		touchedBy(&row.entry, openDiff(ctx, c.Tx, row.owner, row.diff), labels, headers)
		entries = append(entries, row.entry)
	}
	return entries, nil
}

func eventName(action string) string {
	if action == string(eventMerged) {
		return fromJoined
	}
	return action
}

func diffIsErased(parsed map[string]jsontext.Value) bool {
	return string(parsed["erased"]) == "true"
}

type diffSides struct {
	From jsontext.Value `json:"from"`
	To   jsontext.Value `json:"to"`
}

func touchedBy(entry *RecordActivityEntry, diff jsontext.Value, labels map[string]string, headers map[string]bool) {
	var parsed map[string]jsontext.Value
	if err := json.Unmarshal(diff, &parsed); err != nil || diffIsErased(parsed) {
		entry.Unreadable = true
		return
	}
	for _, key := range changeKeys {
		raw, ok := parsed[key]
		if !ok {
			continue
		}
		entry.Changed = append(entry.Changed, key)
		var sides diffSides
		_ = json.Unmarshal(raw, &sides)
		if isBlankAnswer(sides.From) {
			entry.Added = append(entry.Added, key)
		}
		if isBlankAnswer(sides.To) {
			entry.Removed = append(entry.Removed, key)
		}
	}
	if raw, ok := parsed[factNotedOn]; ok {
		var noted struct {
			To string `json:"to"`
		}
		_ = json.Unmarshal(raw, &noted)
		entry.NotedOn = noted.To
	}
	if raw, ok := parsed["fieldValues"]; ok {
		var values diffSides
		_ = json.Unmarshal(raw, &values)
		entry.ChangedQuestions, entry.AddedQuestions, entry.RemovedQuestions = changedQuestions(values.From, values.To, labels, headers)
	}
	if raw, ok := parsed["moved"]; ok {
		var moved struct {
			To movedCounts `json:"to"`
		}
		if json.Unmarshal(raw, &moved) == nil {
			entry.Moved = &moved.To
		}
	}
}

func changedQuestions(from, to jsontext.Value, labels map[string]string, headers map[string]bool) (changed, added, removed []string) {
	before, after := map[string]jsontext.Value{}, map[string]jsontext.Value{}
	_ = json.Unmarshal(from, &before)
	_ = json.Unmarshal(to, &after)
	for _, id := range changedAnswerIDs(from, to) {
		if headers[id] {
			continue
		}
		label, ok := labels[id]
		if !ok {
			label = questionNoLongerAsked
		}
		changed = append(changed, label)
		if isBlankAnswer(before[id]) {
			added = append(added, label)
		}
		if isBlankAnswer(after[id]) {
			removed = append(removed, label)
		}
	}
	slices.Sort(changed)
	slices.Sort(added)
	slices.Sort(removed)
	return slices.Compact(changed), slices.Compact(added), slices.Compact(removed)
}

// requestReachable says whether the reader may see req: anyone but a
// contractor Doula sees every request, and she only those on care she is
// attached to.
func requestReachable(ctx context.Context, c staffauth.Call, req RequestSummary) (bool, error) {
	if !c.Reader.IsAmbientContractor() {
		return true, nil
	}
	if req.EngagementID == nil {
		return false, nil
	}
	attached, err := c.Reader.CanAccessEngagement(ctx, c.Tx, *req.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("client: check request reach: %w", err)
	}
	return attached, nil
}

func readRequestEntries(ctx context.Context, c staffauth.Call, after *pagecursor.Cursor) ([]RecordActivityEntry, error) {
	requests, err := listRequestsForClient(ctx, c.Tx, c.ClientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	var out []RecordActivityEntry
	for _, req := range requests {
		if reach, err := requestReachable(ctx, c, req); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		} else if !reach {
			continue
		}
		asked := RecordActivityEntry{
			ID: requestEntryPrefix + req.RequestID + ":a", At: req.RequestedAt, Event: "request_asked",
			ActorName: req.RequestedByName, ActorKind: string(activity.ActorStaff), ActorStaffID: req.RequestedBy,
			Request: &RecordActivityRequest{RequestID: req.RequestID, Kind: req.Kind, State: req.State, EngagementID: req.EngagementID},
		}
		if entryBefore(asked.At, asked.ID, after) {
			out = append(out, asked)
		}
		if req.DecidedAt == nil {
			continue
		}
		decided := RecordActivityEntry{
			ID: requestEntryPrefix + req.RequestID + ":d", At: *req.DecidedAt, Event: "request_" + req.State,
			ActorName: *req.DecidedByName, ActorKind: string(activity.ActorStaff), ActorStaffID: *req.DecidedBy,
			Request: &RecordActivityRequest{RequestID: req.RequestID, Kind: req.Kind, State: req.State, DecidedByName: req.DecidedByName, Reason: req.Reason, EngagementID: req.EngagementID},
		}
		if entryBefore(decided.At, decided.ID, after) {
			out = append(out, decided)
		}
	}
	return out, nil
}
