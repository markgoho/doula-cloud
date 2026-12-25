package visit

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/visitlist"
)

// pageSize is the fixed number of Visits returned per page, matching
// message.pageSize's reasoning.
const pageSize = 30

// Visit is one row of a Visit list: who it's assigned to, when it was
// created, when it is scheduled (#250), its own free-text notes (#251)
// -- both nullable, since a Visit may carry no scheduled instant and no
// notes have ever been written against it -- and its derived type
// (#281). Staff-only: no Client-facing read path exists for a Visit at
// all (#251's own AC), so there is nothing to gate Notes or Type out of
// yet -- Type inherits this same gate rather than a rule of its own,
// since nothing about it is more sensitive than the Visit it describes.
type Visit struct {
	VisitID     string     `json:"visitId"`
	StaffID     string     `json:"staffId"`
	StaffName   string     `json:"staffName"`
	CreatedAt   time.Time  `json:"createdAt"`
	ScheduledAt *time.Time `json:"scheduledAt,omitempty"`
	// ScheduledEndAt is the planned end (#3935), apart from DurationMinutes.
	ScheduledEndAt *time.Time `json:"scheduledEndAt,omitempty"`
	Notes          *string    `json:"notes,omitempty"`
	// StartedAt and DurationMinutes (#3472) are when the Visit began and how
	// long it lasted, as the Staff member who recorded it gave them. Nil
	// until recorded.
	StartedAt       *time.Time `json:"startedAt,omitempty"`
	DurationMinutes *int       `json:"durationMinutes,omitempty"`
	// Place is where the Visit happened (#3865), nil until recorded.
	Place *Place `json:"place,omitempty"`
	// Type is DeriveType's own output (type.go): prenatal, birth or
	// postpartum. Computed fresh on every read from this row's own times and
	// the Engagement's pregnancy_ended_on, so correcting that date retypes
	// every Visit at once, except one a Staff member gave a type. The
	// calendar day each instant falls on is the Practice's own, not
	// UTC's and not the reader's (#953).
	Type Type `json:"type"`
	// IsOffEngagement is true for a Visit not yet happened (future or undated) whose Doula has been taken
	// off the Engagement (#2596, off_engagement.go).
	IsOffEngagement bool `json:"isOffEngagement"`
	// ListItems is the list kept for this Visit (#3934): the items done for
	// it and, on the next Visit, every open one. TakesListItems is true on the
	// next Visit alone, while care has not ended. ListHandler sets both on
	// Upcoming and Items.
	ListItems      []visitlist.Item `json:"listItems,omitempty"`
	TakesListItems bool             `json:"takesListItems,omitzero"`
}

// ListResponse is the standard cursor-pagination envelope from
// docs/api-design.md section 4.
type ListResponse struct {
	// Upcoming (#2755) is every Visit not over yet and every
	// unscheduled one, soonest first and unscheduled last, over the whole
	// Engagement and not paged: an Engagement's coming Visits are few. Served
	// on the first page; later pages carry an empty one.
	Upcoming []Visit `json:"upcoming"`
	// Items is the Earlier run alone: Visits over before now, newest day
	// first, paged by (scheduled_at, id).
	Items      []Visit `json:"items"`
	NextCursor *string `json:"nextCursor,omitempty"`
	HasMore    bool    `json:"hasMore"`
	// Next (#2755) is the earliest Visit not over yet, over the
	// whole Engagement rather than this page, so the record's at-a-glance
	// "Next Visit" does not wait on paging. Present on the first page only,
	// and only where such a Visit exists.
	Next *Visit `json:"next,omitempty"`
	// Last (#2991) is the newest Visit over before now, over the whole
	// Engagement, so the Visits state line's "Last Visit" does not depend on
	// which rows the first page held. Present on the first page only, and
	// only where such a Visit exists.
	Last *Visit `json:"last,omitempty"`
	// WaitingListItems is every open item when no Visit is to come (#3934).
	// They go on the next one added. On the first page only.
	WaitingListItems []visitlist.Item `json:"waitingListItems,omitempty"`
}

// ListHandler lists Visits under an Engagement, regardless of which Doula
// it's assigned to -- same "any Staff at the Practice can see it" visibility
// as engagement.ListHandler, narrowed the same way by ADR-0008's attachment
// rule for a contractor Doula. Must be mounted behind staffauth.Middleware.
//
// The first page names every upcoming Visit (#2755), and the paged items are
// the Earlier run, (scheduled_at, id) DESC, the order the Practice Schedule
// pages by. Before #2755 the page ran by created_at, so a Visit scheduled
// for next week but created early fell off the first page.
func ListHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		if pagecursor.RefuseInURL(w, r, "/engagements/{engagementId}/visits/list") {
			return
		}
		serveVisits(w, r, c, "")
	}, staffauth.EngagementReach("This Engagement can't be found"))
}

// PageHandler is ListHandler with its cursor in a request body: the cursor
// holds the day of a Visit, and a URL is logged (#4011). It writes nothing.
// Must be mounted behind staffauth.Middleware.
func PageHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		if cursor, ok := pagecursor.FromBody(w, r); ok {
			serveVisits(w, r, c, cursor)
		}
	}, staffauth.EngagementReach("This Engagement can't be found"))
}

func serveVisits(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call, cursor string) {
	ctx := r.Context()
	var next, last *Visit
	upcoming := []Visit{}
	page, ok := pagecursor.FetchFrom(w, cursor, "This page of the list can't be found. Load the list again.", pageSize,
		func(after *pagecursor.Cursor) ([]Visit, error) {
			// Read once for the whole page, before the rows: every Visit on
			// it types against the same Practice's day (#953). The zone comes
			// from practicetimezone, which owns it for every calendar-day
			// comparison in the BFF rather than only for this one (#1166).
			zone, err := practicetimezone.Load(ctx, c.Tx, c.PracticeID)
			if err != nil {
				return nil, err //nolint:wrapcheck // Fetch turns any error into the 500
			}
			if after == nil {
				// #2755: the first page also names the Visit that is next.
				if next, err = nextVisit(ctx, c.Tx, c.EngagementID, zone); err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					return nil, err
				}
				if last, err = lastVisit(ctx, c.Tx, c.EngagementID, zone); err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					return nil, err
				}
				if upcoming, err = upcomingVisits(ctx, c.Tx, c.EngagementID, zone); err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					return nil, err
				}
			}
			return listEarlierVisits(ctx, c.Tx, c.EngagementID, after, zone)
		},
		func(v Visit) (time.Time, string) { return *v.ScheduledAt, v.VisitID })
	if !ok {
		return
	}

	resp := ListResponse{Upcoming: upcoming, Items: page.Items, HasMore: page.HasMore, NextCursor: page.Next, Next: next, Last: last}
	if err := addLists(ctx, c.Tx, c.EngagementID, &resp, cursor == ""); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(http.StatusOK, resp)
}

// addLists puts each Visit's list on it (#3934).
func addLists(ctx context.Context, tx *sql.Tx, engagementID string, resp *ListResponse, isFirstPage bool) error {
	byID := map[string]*Visit{}
	ids := []string{}
	for _, run := range [][]Visit{resp.Upcoming, resp.Items} {
		for i := range run {
			byID[run[i].VisitID] = &run[i]
			ids = append(ids, run[i].VisitID)
		}
	}
	done, err := visitlist.ForVisits(ctx, tx, engagementID, ids)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("visit: read lists: %w", err)
	}
	for id, items := range done {
		byID[id].ListItems = items
	}
	if !isFirstPage {
		return nil
	}
	open, takesMore, err := visitlist.Open(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("visit: read open list: %w", err)
	}
	var next *Visit
	if resp.Next != nil {
		next = byID[resp.Next.VisitID]
	}
	if next == nil {
		resp.WaitingListItems = open
		return nil
	}
	next.ListItems = append(open, next.ListItems...)
	next.TakesListItems = takesMore
	return nil
}

// listEarlierVisits is filtered by engagementID explicitly, on top of the RLS
// scoping staffauth.Middleware already set up on tx -- the app layer's own
// filter, so a bug in either one alone can't leak rows.
//
// Joins engagements for kind and pregnancy_ended_on -- #281's own pivot -- rather
// than a second query per row: one Engagement backs every row this
// query returns, so the join adds one lookup for the whole page, not
// one per Visit. Read as ::text, matching outcome.go's own convention,
// so DeriveType compares two YYYY-MM-DD strings rather than a
// time.Time whose zone would have to be guessed.
//
// staff is a LEFT JOIN, not the INNER JOIN it used to be (#1322):
// staff_practice_visibility (00002) reaches a staff row only through a
// live practice_memberships row, so once the assigned Doula's own
// Membership ends -- a plain departure or ADR-0033's login deletion,
// both a hard DELETE FROM practice_memberships -- an INNER JOIN drops
// the Visit from the whole result set, not just her name from it, which
// is the audit-trail gap CLAUDE.md names ("who did it and when" must
// stay answerable). StaffID is read from v.staff_id, which always
// exists, rather than from s.id, which does not once the join finds no
// row; StaffName falls back to activity.DepartedStaffName, the same
// word #887/#1150 settled on for the Activity ledger and #1322's
// message.listMessages now also uses.
//
// zone is the Practice's own timezone, loaded once by the caller (#953):
// it decides which calendar day each row's instant falls on, and every
// row on the page uses the same one.
func listEarlierVisits(ctx context.Context, tx *sql.Tx, engagementID string, after *pagecursor.Cursor, zone *time.Location) ([]Visit, error) {
	query := visitSelect + `
		 WHERE v.engagement_id = $1 AND COALESCE(v.scheduled_end_at, v.scheduled_at) < $2`
	args := []any{engagementID, clock.Now(ctx)}
	if after != nil {
		query += ` AND (v.scheduled_at, v.id) < ($3, $4) ORDER BY v.scheduled_at DESC, v.id DESC LIMIT $5`
		args = append(args, after.At, after.ID, pageSize+1)
	} else {
		query += ` ORDER BY v.scheduled_at DESC, v.id DESC LIMIT $3`
		args = append(args, pageSize+1)
	}

	return queryVisits(ctx, tx, query, args, zone)
}

// upcomingVisits is every Visit on engagementID not over yet and
// every unscheduled one, soonest first, unscheduled last (#2755).
func upcomingVisits(ctx context.Context, tx *sql.Tx, engagementID string, zone *time.Location) ([]Visit, error) {
	return queryVisits(ctx, tx, visitSelect+`
		 WHERE v.engagement_id = $1 AND (v.scheduled_at IS NULL OR COALESCE(v.scheduled_end_at, v.scheduled_at) >= $2)
		 ORDER BY v.scheduled_at ASC NULLS LAST, v.created_at, v.id`, []any{engagementID, clock.Now(ctx)}, zone)
}

// visitSelect is the columns and joins every Visit read shares; $2 is now,
// which offEngagement reads.
const visitSelect = `SELECT v.id, v.staff_id, s.name, v.created_at, v.scheduled_at, v.scheduled_end_at, v.notes, v.started_at, v.duration_minutes, v.recorded_type, v.place, e.kind::text, e.pregnancy_ended_on::text,
		        ` + offEngagementBefore + `$2` + offEngagementAfter + `
		 FROM visits v
		 LEFT JOIN staff s ON s.id = v.staff_id
		 JOIN engagements e ON e.id = v.engagement_id`

// nextVisit is the earliest Visit on engagementID not over yet (#2755), or nil where none is. It is read under the same RLS and
// Engagement filter as the list.
func nextVisit(ctx context.Context, tx *sql.Tx, engagementID string, zone *time.Location) (*Visit, error) {
	list, err := queryVisits(ctx, tx, visitSelect+`
		 WHERE v.engagement_id = $1`+visitlist.ComingFirst, []any{engagementID, clock.Now(ctx)}, zone)
	if err != nil || len(list) == 0 {
		return nil, err
	}
	return &list[0], nil
}

// lastVisit is the newest Visit on engagementID over before now
// (#2991), or nil where none is, read as nextVisit is.
func lastVisit(ctx context.Context, tx *sql.Tx, engagementID string, zone *time.Location) (*Visit, error) {
	list, err := queryVisits(ctx, tx, visitSelect+`
		 WHERE v.engagement_id = $1 AND COALESCE(v.scheduled_end_at, v.scheduled_at) < $2
		 ORDER BY v.scheduled_at DESC, v.id DESC LIMIT 1`, []any{engagementID, clock.Now(ctx)}, zone)
	if err != nil || len(list) == 0 {
		return nil, err
	}
	return &list[0], nil
}

// queryVisits runs one visitSelect-shaped query and scans its rows.
func queryVisits(ctx context.Context, tx *sql.Tx, query string, args []any, zone *time.Location) ([]Visit, error) {
	rows, err := tx.QueryContext(ctx, query, args...)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, fmt.Errorf("visit: list visits: %w", err)
	}
	defer func() { _ = rows.Close() }()

	list := []Visit{}
	for rows.Next() {
		var v Visit
		var staffName sql.NullString
		var scheduledAt sql.NullTime
		var notes sql.NullString
		var startedAt sql.NullTime
		var durationMinutes sql.NullInt32
		var recordedType *Type
		var kind engagementkind.Kind
		var pregnancyEndedOn sql.NullString
		if err := rows.Scan(&v.VisitID, &v.StaffID, &staffName, &v.CreatedAt, &scheduledAt, &v.ScheduledEndAt, &notes, &startedAt, &durationMinutes, &recordedType, &v.Place, &kind, &pregnancyEndedOn, &v.IsOffEngagement); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("visit: scan visit row: %w", err)
		}
		if staffName.Valid {
			v.StaffName = staffName.String
		} else {
			v.StaffName = activity.DepartedStaffName
		}
		if scheduledAt.Valid {
			v.ScheduledAt = &scheduledAt.Time
		}
		if notes.Valid {
			v.Notes = &notes.String
		}
		if startedAt.Valid {
			v.StartedAt = &startedAt.Time
		}
		if durationMinutes.Valid {
			n := int(durationMinutes.Int32)
			v.DurationMinutes = &n
		}
		start := v.CreatedAt
		if v.StartedAt != nil {
			start = *v.StartedAt
		} else if v.ScheduledAt != nil {
			start = *v.ScheduledAt
		}
		var endedOn *string
		if pregnancyEndedOn.Valid {
			endedOn = &pregnancyEndedOn.String
		}
		v.Type = DeriveType(Moment{Start: start, Minutes: v.DurationMinutes, Recorded: recordedType}, kind, endedOn, zone)
		list = append(list, v)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("visit: iterate visit rows: %w", err)
	}
	return list, nil
}
