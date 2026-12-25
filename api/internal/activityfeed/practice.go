package activityfeed

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitygate"
	"doula-cloud/api/internal/activityopen"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

// practicePageSize is the fixed number of rows one page of the feed
// carries.
const practicePageSize = 30

// practiceBatchSize is how many raw rows one query fetches before
// #485's gate is applied per row. It is a multiple of practicePageSize,
// not practicePageSize+1 the way a single-subject reader's own "+1
// sentinel" is: a row can be filtered out here (an unregistered subject
// kind, ADR-0008's money tier, a contractor with no attachment), so a
// batch this feed reads may yield fewer than practicePageSize allowed
// rows even though the table holds more. 4x is a deliberate margin
// against that, not a correctness requirement -- see fetchPage's own
// comment for why a short page is still a correct page, and
// practice_test.go's own page-boundary case for the proof.
const practiceBatchSize = practicePageSize * 4

// PracticeHandler lists a Practice's activity across every subject kind
// #485's registry knows, newest first, cursor-paginated -- #486's AC1.
// Every row is gated individually through activitygate.CanAccessSubject
// and activitygate.CanSeeAction (AC2): an unregistered subject kind is
// refused by the gate itself (activitygate's own doc comment), and
// ADR-0008's money tier is applied the same per-row way the gate already
// states it for a cross-subject reader (activitygate.CanSeeAction's own
// doc comment). Must be mounted behind staffauth.Middleware.
//
// #3623: ?kind= narrows to activity.Groups and ?person= to what Staff
// members did, or to what Clients did for "clients", each one or several
// joined by commas (#4789); each entry says what it opens for this reader, carries
// its detail, and a small edit folds into its run. #3624: ?client= narrows
// to one Client's record and her care, ?engagement= to one piece of care.
func PracticeHandler() apierr.Endpoint[PracticeListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[PracticeListResponse], r *http.Request, c staffauth.Call) {
		n, ok := readNarrowing(w, r, c)
		if !ok {
			return
		}
		q := r.URL.Query()
		if kind := q.Get(paramKind); kind != "" {
			kinds := strings.Split(kind, ",")
			if slices.ContainsFunc(kinds, func(k string) bool { return !slices.Contains(activity.Groups, activity.Group(k)) }) {
				apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgNotShown, map[string]string{paramKind: MsgKindUnknown})
				return
			}
			n.actions = activity.ActionsWhere(func(k activity.Kind) bool { return slices.Contains(kinds, string(k.Group)) })
		}
		if person := q.Get(paramPerson); person != "" {
			who, ok := peopleOf(person)
			if !ok {
				apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgNotShown, map[string]string{paramPerson: MsgPersonUnknown})
				return
			}
			n.people = who
		}
		subjects, ok := subjectsOf(w, r, c, q.Get(paramClient), q.Get(paramEngagement))
		if !ok {
			return
		}
		n.subjects = subjects
		writePage(w, r, c, n)
	})
}

// ClientMomentsHandler is a Client's latest moments across all of her
// care (#3623): her own record's entries and every Engagement's, of the
// kinds activity.Kind.ClientPage names, three to a page. The Client's
// page reads it. Each entry is gated as the Practice feed gates it.
func ClientMomentsHandler() apierr.Endpoint[PracticeListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[PracticeListResponse], r *http.Request, c staffauth.Call) {
		n, ok := readNarrowing(w, r, c)
		if !ok {
			return
		}
		subjects, err := clientSubjects(r.Context(), c.Tx, c.ClientID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		n.subjects = subjects
		n.actions = clientPageActions
		n.pageSize = clientMomentsPageSize
		writePage(w, r, c, n)
	}, staffauth.Client())
}

// clientMomentsPageSize is the Client page's three latest moments.
const clientMomentsPageSize = 3

var clientPageActions = activity.ActionsWhere(activity.Kind.ClientPage)

// The query parameters and the words the Practice feed refuses with.
const (
	paramKind        = "kind"
	paramPerson      = "person"
	MsgNotShown      = "We couldn't show those entries."
	MsgKindUnknown   = "Choose care, money, doulas or practice"
	MsgPersonUnknown = "Choose someone at this Practice"
	paramClient      = "client"
	paramEngagement  = "engagement"
	MsgClientUnknown = "Choose a Client at this Practice"
	MsgCareUnknown   = "Choose care at this Practice"
)

// peopleClients is the ?person= that stands for every Client.
const peopleClients = "clients"

// peopleOf reads ?person=: Staff ids, and peopleClients, joined by commas.
func peopleOf(raw string) ([]string, bool) {
	people := strings.Split(raw, ",")
	for _, person := range people {
		if person != peopleClients && uuid.Validate(person) != nil {
			return nil, false
		}
	}
	return people, true
}

// subjectsOf is the subjects ?client= or ?engagement= narrows to, nil for
// neither. The gate still decides each entry, so a Client or a piece of
// care this reader may not see reads as nothing.
func subjectsOf(w http.ResponseWriter, r *http.Request, c staffauth.Call, client, engagement string) ([]string, bool) {
	switch {
	case client != "":
		if uuid.Validate(client) != nil {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgNotShown, map[string]string{paramClient: MsgClientUnknown})
			return nil, false
		}
		subjects, err := clientSubjects(r.Context(), c.Tx, client)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return nil, false
		}
		return subjects, true
	case engagement != "":
		if uuid.Validate(engagement) != nil {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgNotShown, map[string]string{paramEngagement: MsgCareUnknown})
			return nil, false
		}
		return []string{engagement}, true
	}
	return nil, true
}

func readNarrowing(w http.ResponseWriter, r *http.Request, c staffauth.Call) (narrowing, bool) {
	after, ok := pagecursor.FromQuery(w, r, pagecursor.Decode, "This page of the list can't be found. Load the list again.")
	if !ok {
		return narrowing{}, false
	}
	zone, err := practicetimezone.Load(r.Context(), c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return narrowing{}, false
	}
	return narrowing{after: after, zone: zone.String(), pageSize: practicePageSize}, true
}

func writePage(w http.ResponseWriter, r *http.Request, c staffauth.Call, n narrowing) {
	resp, err := fetchPage(r.Context(), c.Tx, c.Reader, c.PracticeID, n)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	apierr.WriteJSON(w, http.StatusOK, resp)
}

// clientSubjects is the Client and every Engagement of hers this reader's
// RLS reaches; the gate still decides each entry.
func clientSubjects(ctx context.Context, tx *sql.Tx, clientID string) ([]string, error) {
	rows, err := tx.QueryContext(ctx, `SELECT id::text FROM engagements WHERE client_id = $1`, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("activityfeed: read client engagements: %w", err)
	}
	defer func() { _ = rows.Close() }()
	subjects := []string{clientID}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("activityfeed: scan client engagement: %w", err)
		}
		subjects = append(subjects, id)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("activityfeed: iterate client engagements: %w", err)
	}
	return subjects, nil
}

// personSubjectKind is the one subject kind whose subject_id names a
// person the feed can put a name to (#1148): a membership row's is a
// staff_id. Named once because both halves of the answer need it -- the
// query's own join guard, and resolveSubjectName's decision about which
// rows get a name -- and two spellings of "which kind is a person" is
// exactly the drift a second person-kind would land in. A second one
// turns this into a set and both readers follow it; activitygate's
// registry is the third place that would change, and its own guard test
// is what makes sure that one is not forgotten.
const personSubjectKind = activity.SubjectMembership

// listPracticeActivityQueryTemplate and its "after" counterpart carry no
// subject_kind clause at all -- the one thing that makes this a
// practice-wide feed rather than a single-subject query. %[1]d is practiceBatchSize+1 (the "+1 sentinel"
// pattern engagement.go already uses, generalized to a batch): a compile-
// time constant this package itself wrote, never request input, so
// gosec's G201 does not apply.
//
// AC8's own note, no new index: activity_subject
// (00058_activity_subject_id_index.sql) is a (practice_id, subject_kind,
// subject_id, created_at DESC, id DESC) prefix, built for a single
// subject's own range scan -- it cannot serve this query's bare
// `WHERE practice_id = $1 ORDER BY created_at DESC, id DESC`, which asks
// for every subject_kind interleaved by time. Adding an index the read
// side alone would use is a schema change, and #486 rules that out of
// scope alongside every other Activity-table change. Measured instead
// (perf_test.go's TestPracticeQueryPlanAtScale, 2026-09-04, seeded via
// this repo's own Podman Postgres): at 5,000 activity rows for one
// Practice -- generous headroom over a 14-doula agency's
// first couple of years, going by the design brief's own "eleven events
// on a page" estimate for a single Engagement -- EXPLAIN (ANALYZE,
// BUFFERS) shows `Limit -> Sort (top-N heapsort) -> Bitmap Heap Scan on
// activity via activity_subject's own practice_id prefix`, executing in
// 15-25ms across repeated runs (machine variance, not a regression -- the
// plan shape is what stays fixed). The Sort node is unavoidable without
// the index this ticket isn't adding: every one of the practice_id's own
// matching rows has to be joined and ordered before LIMIT can trim it,
// since no index leaves the rows already in (created_at, id) order across
// every subject_kind. Most of that time is the actor-name JOIN to staff
// re-evaluating its own RLS policy per row (a pre-existing cost
// client.detail.go's own staff
// joins already pay, not something new here) rather than the activity
// scan itself, which alone runs in under a millisecond. The perf test now
// EXPLAINs listPracticeActivityQuery itself (moved into this package,
// perf_test.go's own doc comment explains why) rather than a hand-copied
// literal, so this comment's numbers can't silently drift from the query
// that actually ships.
//
// Re-measured after #1148 added the subject join below, on the same
// fixture (2026-09-10): Limit -> Sort (top-N heapsort, 41kB) over three
// nested-loop left joins, with the activity scan itself an Index Scan on
// activity_subject's practice_id prefix in 0.5 ms; 8.3 ms planning, 13.1
// ms execution, and no JIT section at all -- which is the number that
// matters, given #1077 measured what a staff-table plan crossing
// jit_above_cost costs (00111's own doc comment). The scan node is an
// Index Scan here where the paragraph above recorded a Bitmap Heap Scan;
// both are the same activity_subject prefix and the planner's choice
// between them moves with the fixture, so the fixed shape is
// Limit -> Sort -> a practice_id-prefixed scan of activity, not the
// particular scan node.
//
// Caveat this re-measurement shares with the one above: every seeded row
// is subject_kind = 'engagement', so the subject join's equality guard
// excludes all 5,000 of them and it is never driven. That is the shape a
// real Practice's feed mostly has -- Membership events are rare beside
// Engagement ones -- but it does mean this number does not price the
// join's own work on a feed dominated by roster rows.
//
// Caveat this measurement doesn't cover: all 5,000 rows sit on one
// subject_id, which activity_subject's own index serves more cheaply than
// a real multi-subject Practice's mixed rows would. If a Practice's
// activity volume ever grows past what a top-N heapsort over a Bitmap
// Heap Scan keeps fast, that is new evidence for a follow-up ticket to
// add a (practice_id, created_at DESC, id DESC) index -- not a case this
// one needs to solve against a fixture.
//
// Re-measured after 00116 (#1256) added a fourth policy on staff so the
// subj join's own subject could resolve to a real name once she has
// left: 67 ms on this same all-live-actor fixture (TestPracticeQueryPlan
// AtScale), against the 13.1 ms recorded above -- every one of the
// 5,000 actor-staff reads now costs one SECURITY DEFINER function call.
// TestPracticeQueryPlanWithDepartedMembershipSubjects is the fixture the
// caveat above says this file never had: 5,000 rows where the subj join
// really is driven, every one of them a departed Membership subject.
// 140 ms there, still no JIT section in either case -- the number that
// keeps mattering, per #1077 and per 00116's own doc comment, which
// records the version of this policy that priced the Engagement ledger's
// own JIT canary almost to its ceiling and why the shipped shape does
// not.
//
// Re-measured after #1281 composed activitypage.SharedActorJoin into this
// query instead of hand-writing its columns and joins a second time:
// TestListPracticeActivityQuery_ComposesTheSharedActorJoin
// (perf_test.go) pins listPracticeActivityQuery byte-for-byte against the
// text this section describes, so the change could not have moved the
// plan -- and the two fixtures above were re-run to confirm it did not
// (2026-09-21): TestPracticeQueryPlanAtScale, 78.8 ms (against the 67 ms
// recorded above -- machine variance, not a regression, same shape);
// TestPracticeQueryPlanWithDepartedMembershipSubjects, 147.2 ms (against
// 140 ms above). Both still Limit -> Sort (top-N heapsort) -> an
// activity_subject-prefixed scan, still no JIT section in either case.
//
// Re-measured after #2006 added the se and sc joins below (2026-10-26):
// TestPracticeQueryPlanAtScale, 202 ms; TestPracticeQueryPlanWith
// DepartedMembershipSubjects, 419 ms. Both higher than the numbers
// above, and not from the new joins: in the plan, the actor-staff join
// alone took 171 ms of the 194 ms under the Sort, the se join (an
// Index Scan on engagements_pkey, 5,000 loops) about 11 ms, and the sc
// join (a Materialize over the Practice's clients) about 3 ms. The
// Podman VM ran slower this day than the day above. Same shape: Limit ->
// Sort (top-N heapsort) -> an activity_subject-prefixed scan, no JIT
// section.
//
// Re-measured after #2095 read sc.family_name as well (2026-10-26): one
// more column from a row the sc join already fetches, no new join.
// TestPracticeQueryPlanAtScale, 98 ms; TestPracticeQueryPlanWith
// DepartedMembershipSubjects, 176 ms. The same plan shape, no JIT
// section; lower than the numbers just above because the Podman VM was
// quieter, not because anything got cheaper.
//
// Re-measured after #2111 read c.family_name in SharedActorJoin.Columns
// (2026-10-26): one more column from a row the c join already fetches, no
// new join. TestPracticeQueryPlanAtScale, 107 ms; TestPracticeQueryPlan
// WithDepartedMembershipSubjects, 263 ms. The same plan shape, Limit ->
// Sort (top-N heapsort), no JIT section; the spread against the numbers
// above is the shared Podman VM, which three sessions were using at once.
//
// The subject join (subj) is #1148's own addition: a feed spanning many
// subject kinds has to say who a roster change happened to, or "Roles
// changed" names the actor and nobody else, and a reader cannot tell one
// roster change from another. It is a third LEFT JOIN on a table this
// query already joins once, guarded by an equality on a.subject_kind so
// it does no work at all for the Engagement and Client rows that make up
// most of the feed, and it resolves nothing a row does not already carry
// -- subject_id is a uuid column (00051), and a membership row's is a
// staff_id.
//
// It is a join and not a read of a.diff on purpose: the shared reader
// carries no diff (#1150 is the ticket for that), and a name copied into
// a diff at write time would be a second place a Practice's roster
// spells a person, free to drift from the staff row -- and, #1256 found,
// unable to honor ADR-0033's redaction, since activity is INSERT-only
// and a diff-carried name would survive a later login deletion forever.
// 00116's RLS policy on staff reads the row's current state instead, so
// a redaction this join's own subject already sits behind takes effect
// the moment it is written, with nothing here to update.
//
// %[2]s is personSubjectKind, interpolated for the same reason
// %[1]d is: a package-internal constant, never request input, and naming
// the constant rather than repeating the literal is what keeps the write
// side and this join from drifting apart.
//
// %[3]s and %[4]s are activitypage.SharedActorJoin's own Columns and
// Joins (#1281): this feed has no single subject to scope by, so it
// cannot call activitypage.Statement itself, but the actor half of its
// row is the same fact activitypage.List resolves for every
// subject-scoped reader, reached the same way. Composing the one
// exported value rather than hand-writing the three columns and two
// joins again is what keeps this query and activitypage's from drifting
// on what those columns are or how they are reached -- #1150 already did
// that for what a name resolves to (ActorName below); this is the SQL
// that reaches it.
//
// %[5]s and %[6]s are activity.SubjectEngagement and SubjectClient: the
// se and sc joins are #2006's, and name the Client an Engagement's row or
// a Client record's own row is about. Like subj, each is guarded by an
// equality on a.subject_kind, so a Membership or Practice row drives
// neither, and each is a primary-key lookup on a table this query
// already reads.
// #3623 widened both texts into one. $2 and $3 are the cursor, NULL on the
// first page. $4 is the actions of the ?kind= the reader chose, $5 the
// people of ?person=, $8 the subjects a Client's moments read, each
// NULL for no narrowing; all three are bound, never spliced in.
//
// $6 is every small action (activity.Kind.Small) and $7 the Practice's
// timezone. A small entry folds into the newest entry of its run -- the
// same action, by the same actor, to the same subject and the same thing
// (%[15]s), on the same day in the Practice's own zone -- and reads that
// run's count. The fold is decided here, in SQL, by an anti-join and not
// on the page: a row folds away whenever a newer row of its run exists on
// its day, whichever page that row lands on, so the cursor (the last raw
// row examined) never splits a run, and the count reads the whole run,
// both sides of a page edge. Both subqueries are range scans of
// activity_subject, keyed on the row's own subject.
//
// %[18]s is the cursor, empty on the first page; a later page's is an
// index condition on activity_practice_recent (00269), so a deep page
// starts where it resumes rather than reading every newer row first.
// Re-measured after #3623 (2026-12-16): without 00269 the fold costed the
// plan past jit_above_cost and the first page took 9.5 s, 9.4 s of it JIT;
// a narrowing that matched four rows of 5,000 took 8.4 s, all JIT. With
// 00269's three indexes every plan is an index walk in order with no JIT
// section. TestPracticeFeedPlanAtScale (5,000 rows, a third of them small
// edits): every kind 4.2 ms, money 2.4 ms, a kind with no rows 1.8 ms, a
// person with four rows 3.2 ms, a Client's moments 3.1 ms;
// TestPracticeQueryPlanAtScale 9.9 ms. TestPracticeFeed_PlanStaysSmall
// holds every narrowing under jit_above_cost and its subplans to 45.
const listPracticeActivityQueryTemplate = `SELECT a.id, a.subject_kind, a.subject_id, a.action, a.actor_kind::text,
	       %[3]s, subj.name, sc.given_name, sc.preferred_name, sc.family_name, a.created_at,
	       NULLIF(a.diff ->> '%[7]s', '')::timestamptz, (a.diff ->> '%[8]s')::timestamptz,
	       a.diff ->> '%[9]s', a.diff ->> '%[10]s',
	       CASE WHEN a.action IN ('%[11]s', '%[12]s', '%[13]s', '%[14]s') THEN a.diff::text END,
	       a.diff::text,
	       CASE WHEN a.action = ANY($4::text[])
	            THEN (SELECT count(*) FROM activity f WHERE %[15]s AND f.created_at >= %[16]s AND (f.created_at, f.id) <= (a.created_at, a.id))
	            ELSE 1 END,
	       a.actor_staff_id::text, a.written_on_device_at
	FROM activity a
	%[4]s
	LEFT JOIN staff subj ON a.subject_kind = '%[2]s' AND subj.id = a.subject_id
	LEFT JOIN engagements se ON a.subject_kind = '%[5]s' AND se.id = a.subject_id
	LEFT JOIN clients sc ON sc.id = CASE WHEN a.subject_kind = '%[6]s' THEN a.subject_id ELSE se.client_id END
	WHERE a.practice_id = $1%[18]s
	  AND ($2::text[] IS NULL OR a.action = ANY($2::text[]))
	  AND ($3::text[] IS NULL OR a.actor_staff_id = ANY(array_remove($3::text[], 'clients')::uuid[])
	       OR ('clients' = ANY($3::text[]) AND a.actor_kind = 'client'))
	  AND ($6::uuid[] IS NULL OR (a.subject_kind IN ('%[5]s', '%[6]s') AND a.subject_id = ANY($6::uuid[])))
	  AND NOT (a.action = ANY($4::text[])
	           AND EXISTS (SELECT 1 FROM activity f WHERE %[15]s AND (f.created_at, f.id) > (a.created_at, a.id) AND f.created_at < %[17]s))
	ORDER BY a.created_at DESC, a.id DESC LIMIT %[1]d`

// sameRun is a row f of the same run as a, short of its day.
const sameRun = `f.practice_id = a.practice_id AND f.subject_kind = a.subject_kind AND f.subject_id = a.subject_id
	  AND f.action = a.action AND f.actor_kind = a.actor_kind
	  AND f.actor_staff_id IS NOT DISTINCT FROM a.actor_staff_id AND f.actor_client_id IS NOT DISTINCT FROM a.actor_client_id
	  AND f.diff ->> 'notice' IS NOT DISTINCT FROM a.diff ->> 'notice'
	  AND COALESCE(f.diff ->> 'contractId', f.diff ->> 'invoiceId', f.diff ->> 'visitId', f.diff ->> 'offerId', f.diff ->> 'superbillId', CASE WHEN $7::boolean THEN f.diff ->> 'claimId' END)
	      IS NOT DISTINCT FROM COALESCE(a.diff ->> 'contractId', a.diff ->> 'invoiceId', a.diff ->> 'visitId', a.diff ->> 'offerId', a.diff ->> 'superbillId', CASE WHEN $7::boolean THEN a.diff ->> 'claimId' END)`

const (
	dayStart    = `(date_trunc('day', a.created_at AT TIME ZONE $5) AT TIME ZONE $5)`
	dayEnd      = `((date_trunc('day', a.created_at AT TIME ZONE $5) + interval '1 day') AT TIME ZONE $5)`
	afterCursor = `
	  AND (a.created_at, a.id) < ($8::timestamptz, $9::uuid)`
)

func practiceQuery(cursor string) string {
	return fmt.Sprintf(listPracticeActivityQueryTemplate, //nolint:gosec // every interpolated value is a package-internal constant, not request input
		practiceBatchSize+1, personSubjectKind, activitypage.SharedActorJoin.Columns, activitypage.SharedActorJoin.Joins,
		activity.SubjectEngagement, activity.SubjectClient, activity.DiffKeyVisitScheduledAt, activity.DiffKeyVisitCreatedAt,
		activity.DiffKeyAssignedStaffIDBefore, activity.DiffKeyAssignedStaffIDAfter, activity.ActionInvoicesExported, activity.ActionClientsExported, activity.ActionContractsExported, activity.ActionPracticeOnCallChanged,
		sameRun, dayStart, dayEnd, cursor)
}

var (
	listPracticeActivityQuery      = practiceQuery("")
	listPracticeActivityAfterQuery = practiceQuery(afterCursor)
)

// smallActions is every action that folds.
var smallActions = activity.ActionsWhere(func(k activity.Kind) bool { return k.Small })

// narrowing is what one read of the feed asks for beyond the Practice.
type narrowing struct {
	after    *pagecursor.Cursor
	actions  []string
	people   []string
	subjects []string
	zone     string
	pageSize int
	// claims is whether the reader may read Claims. One who may not gets
	// entries about two Claims folded as one.
	claims bool
}

// query is the text n reads and its arguments.
func (n narrowing) query(practiceID string) (string, []any) {
	args := []any{practiceID, nullable(n.actions), nullable(n.people), smallActions, n.zone, nullable(n.subjects), n.claims}
	if n.after == nil {
		return listPracticeActivityQuery, args
	}
	return listPracticeActivityAfterQuery, append(args, n.after.At, n.after.ID)
}

// nullable is list as a bound array, or NULL for no list at all.
func nullable(list []string) any {
	if list == nil {
		return nil
	}
	return list
}

// rawEntry is Entry plus the row id fetchPage needs to mint a cursor but
// never puts in the response, the same shape engagement.activityRow
// already uses, a reassignment's two staff ids, which fetchPage resolves
// to names, and the diff activityopen reads.
type rawEntry struct {
	PracticeEntry
	cursorID           string
	movedFrom, movedTo sql.NullString
	diff               string
}

// fetchPage is n's page: the first batch that holds a row this reader may
// see, or an empty page once the feed has no more. A batch of rows the gate
// refuses is read past and never sent, since a page with no entries reads as
// "Nothing has happened yet.".
func fetchPage(ctx context.Context, tx *sql.Tx, reader staffauth.Reader, practiceID string, n narrowing) (PracticeListResponse, error) {
	gateCache := map[string]bool{}
	for {
		resp, last, err := fetchBatch(ctx, tx, reader, practiceID, n, gateCache)
		if err != nil || len(resp.Items) > 0 || !resp.HasMore {
			return resp, err
		}
		n.after = &pagecursor.Cursor{At: last.CreatedAt, ID: last.cursorID}
	}
}

// fetchBatch reads one practiceBatchSize(+1)-row batch, gates each row in
// order through activitygate, and stops the moment n.pageSize allowed rows
// are collected. It answers the last row it examined, where the next batch
// resumes.
//
// The cursor and hasMore are both read off the last RAW row examined,
// never off the last ALLOWED one: a page boundary that lands mid-batch on
// a row the gate refuses must still be resumable from exactly that point,
// or the next page silently skips whatever came after it. gateCache
// memoizes CanAccessSubject per (subjectKind, subjectID) seen in this
// request -- activitygate.CanAccessSubject is a pure in-memory check for an
// Owner, an Admin or an employee (staffauth.Reader.CanAccessEngagement/
// CanAccessClient's own fast path), so this only matters for a
// contractor, where it turns practiceBatchSize+1 possible round trips into
// one per distinct subject actually seen.
//
// A folded run is gated as one: every row of it shares the subject and
// the action the gate decides by.
func fetchBatch(ctx context.Context, tx *sql.Tx, reader staffauth.Reader, practiceID string, n narrowing, gateCache map[string]bool) (PracticeListResponse, rawEntry, error) {
	n.claims = claim.MayRead(reader)
	rows, err := queryBatch(ctx, tx, practiceID, n)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return PracticeListResponse{}, rawEntry{}, err
	}

	// The sentinel row (see the query templates' own comment) says more
	// exist beyond this batch regardless of how many of the batch's own
	// rows the gate allows -- drop it from what gets examined/gated.
	moreBeyondBatch := len(rows) > practiceBatchSize
	if moreBeyondBatch {
		rows = rows[:practiceBatchSize]
	}

	items := []PracticeEntry{}
	opened := []activityopen.Entry{}
	moves := []move{}
	examinedIndex := -1
	for i, row := range rows {
		examinedIndex = i
		key := row.SubjectKind + "|" + row.SubjectID
		can, cached := gateCache[key]
		if !cached {
			can, err = activitygate.CanAccessSubject(ctx, tx, reader, row.SubjectKind, row.SubjectID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return PracticeListResponse{}, rawEntry{}, fmt.Errorf("activityfeed: check subject access: %w", err)
			}
			gateCache[key] = can
		}
		if can && activitygate.CanSeeAction(reader, row.SubjectKind, row.Action) {
			if row.Action == string(activity.ActionVisitReassigned) && row.movedFrom.Valid && row.movedTo.Valid {
				moves = append(moves, move{index: len(items), from: row.movedFrom.String, to: row.movedTo.String})
			}
			items = append(items, row.PracticeEntry)
			opened = append(opened, activityopen.Entry{SubjectKind: row.SubjectKind, SubjectID: row.SubjectID, Action: row.Action, Diff: []byte(row.diff)})
			if len(items) == n.pageSize {
				break
			}
		}
	}

	if err := nameTheMoves(ctx, tx, items, moves); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return PracticeListResponse{}, rawEntry{}, err
	}
	said, err := activityopen.Resolve(ctx, tx, reader, opened)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return PracticeListResponse{}, rawEntry{}, fmt.Errorf("activityfeed: resolve what entries open: %w", err)
	}
	for i := range items {
		items[i].Opens = said[i].Opens
		items[i].Facts = said[i].Detail
	}

	resp := PracticeListResponse{Items: items}
	if examinedIndex < 0 {
		return resp, rawEntry{}, nil
	}
	last := rows[examinedIndex]
	resp.HasMore = examinedIndex < len(rows)-1 || moreBeyondBatch
	if resp.HasMore {
		next := pagecursor.Encode(last.CreatedAt, last.cursorID)
		resp.NextCursor = &next
	}
	return resp, last, nil
}

func queryBatch(ctx context.Context, tx *sql.Tx, practiceID string, n narrowing) ([]rawEntry, error) {
	query, args := n.query(practiceID)
	rows, err := tx.QueryContext(ctx, query, args...) //nolint:gosec // query is one of two package-internal constants; every request value is a bound argument
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, fmt.Errorf("activityfeed: query practice batch: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []rawEntry{}
	for rows.Next() {
		var row rawEntry
		var actorKind string
		var staffName, clientGivenName, clientPreferredName, clientFamilyName, operatorName, subjectName sql.NullString
		var subjectClientGivenName, subjectClientPreferredName, subjectClientFamilyName sql.NullString
		var visitScheduledAt, visitAddedAt sql.NullTime
		var exportDiff, actorStaffID sql.NullString
		if err := rows.Scan(&row.cursorID, &row.SubjectKind, &row.SubjectID, &row.Action, &actorKind,
			&staffName, &clientGivenName, &clientPreferredName, &clientFamilyName, &operatorName, &subjectName,
			&subjectClientGivenName, &subjectClientPreferredName, &subjectClientFamilyName, &row.CreatedAt, &visitScheduledAt, &visitAddedAt, &row.movedFrom, &row.movedTo, &exportDiff,
			&row.diff, &row.Count, &actorStaffID, &row.WrittenAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("activityfeed: scan practice activity row: %w", err)
		}
		row.ID = row.cursorID
		row.ActorKind = actorKind
		row.ActorStaffID = actorStaffID.String
		if kind, ok := activity.KindOf(row.SubjectKind, row.Action); ok {
			row.Group = kind.Group
			row.Small = kind.Small
		}
		if visitScheduledAt.Valid {
			row.VisitScheduledAt = &visitScheduledAt.Time
		}
		if visitAddedAt.Valid {
			row.VisitAddedAt = &visitAddedAt.Time
		}
		if exportDiff.Valid {
			row.Diff = jsontext.Value(exportDiff.String)
		}
		// #2111: this feed sets every Client at the Practice side by side,
		// so a Client actor reads her full name, as the subject name beside
		// it does.
		row.ActorName = activitypage.ActorName(actorKind, staffName, clientGivenName, clientPreferredName, clientFamilyName, operatorName, activitypage.ActorFullName)
		row.SubjectName = resolveSubjectName(row.SubjectKind, subjectName, subjectClientGivenName, subjectClientPreferredName, subjectClientFamilyName)
		items = append(items, row)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("activityfeed: iterate practice activity rows: %w", err)
	}
	return items, nil
}

// resolveSubjectName says who a row happened to, for the subject kinds
// whose subject_id is a person (#1148). Only membership is one today:
// its subject_id is a staff_id, and the roster change the row records is
// unreadable without the name -- "Roles changed" alone names the actor
// and leaves the reader to guess whose roles moved. An Engagement's or a
// Client's own rows name the Client (#2006): this feed spans every Client
// the Practice holds, and "Contract sent" without a name left the reader
// unable to say whose. The name is read through the Client's row as it
// stands, never a copy in the diff, so an Erasure's redaction (ADR-0027)
// reaches every row at once -- the same reason #1256 gave for staff. A
// Practice's own rows (#1255) stay empty: subject_id is the reader's own
// practice_id, so a name would only print the Practice's own name on
// every row of its own feed -- decided empty, deliberately, not merely
// left off.
//
// #1256 closed the gap this comment used to describe: staff_practice_
// visibility (00002) reaches a staff row only through a live
// practice_memberships row, so a departed person's row was unreachable
// here -- the 'removed' event itself, whose subject is by construction
// somebody whose Membership has just gone, and equally the 'joined' and
// 'roles_changed' rows still sitting further down the same feed from
// when she was here. 00116's staff_visible_to_own_practice_membership_
// history policy is the second door: SECURITY DEFINER-shaped like 00111,
// so the planner cannot inline it into this query's plan, it admits a
// staff row this session's Practice has ever recorded a Membership
// event about, whether or not her own membership is still live. subj.name
// (the query's own LEFT JOIN, unchanged by this function) is populated
// whenever either policy admits the row, so subjectName.Valid alone still
// decides real name vs. activity.DepartedStaffName -- this function did
// not need to change shape, only what the column beneath it can see.
//
// activity.DepartedStaffName still covers the one case 00116 leaves
// alone on purpose: a staff row ADR-0033 has redacted. That route was
// chosen over writing the name into the event's diff at write time
// specifically because the diff route cannot honor ADR-0033 -- activity
// is INSERT-only (ADR-0022), so a name baked into a diff would outlive a
// later login deletion and hand back her real name forever, which is
// exactly what ADR-0033's redaction promises stops happening. 00116's own
// doc comment carries the full reasoning and the cost measurement #1077
// asked any fourth staff policy to repeat.
func resolveSubjectName(subjectKind string, subjectName, clientGivenName, clientPreferredName, clientFamilyName sql.NullString) string {
	if subjectKind != personSubjectKind {
		// #2006: an Engagement's row and a Client record's own row name
		// the Client. #2095 made it the full name (personname.Full): this
		// feed spans every Client at the Practice, and two of them can
		// share a first name. Not
		// Valid for a Practice row, which joins no Client, and for a row
		// whose Client this reader's RLS does not reach -- a row the gate
		// refuses anyway.
		if !clientGivenName.Valid {
			return ""
		}
		return personname.Full(clientGivenName.String, clientPreferredName.String, clientFamilyName.String)
	}
	if !subjectName.Valid {
		return activity.DepartedStaffName
	}
	return subjectName.String
}

// move is one allowed visit_reassigned row's two staff ids, by its place
// in the page.
type move struct {
	index    int
	from, to string
}

// nameTheMoves names the Doula each reassignment on the page moved the
// Visit from and to (#2672), read from the staff row as it stands, the way
// engagement.reassignmentDetail reads them: a row this reader's RLS does
// not reach reads activity.DepartedStaffName, and a deleted login reads
// its redacted name (ADR-0033). It runs once per page, on the rows the
// gate allowed, rather than as two more staff joins on the batch query,
// each of which would inline staff's RLS policies again under the Sort.
func nameTheMoves(ctx context.Context, tx *sql.Tx, items []PracticeEntry, moves []move) error {
	if len(moves) == 0 {
		return nil
	}
	ids := make([]string, 0, len(moves)*2)
	for _, m := range moves {
		ids = append(ids, m.from, m.to)
	}
	rows, err := tx.QueryContext(ctx, `SELECT id::text, name FROM staff WHERE id = ANY($1::uuid[])`, ids)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return fmt.Errorf("activityfeed: name reassigned staff: %w", err)
	}
	defer func() { _ = rows.Close() }()
	names := map[string]string{}
	for rows.Next() {
		var id, name string
		if err := rows.Scan(&id, &name); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("activityfeed: scan reassigned staff: %w", err)
		}
		names[id] = name
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("activityfeed: iterate reassigned staff: %w", err)
	}
	for _, m := range moves {
		items[m.index].ReassignedFromName = movedStaffName(names, m.from)
		items[m.index].ReassignedToName = movedStaffName(names, m.to)
	}
	return nil
}

func movedStaffName(names map[string]string, id string) string {
	if name, ok := names[id]; ok {
		return name
	}
	return activity.DepartedStaffName
}
