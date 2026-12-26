package client

import (
	"context"
	"database/sql"
	"doula-cloud/api/internal/practicetimezone"
	"fmt"
	"strings"
	"time"
)

// The care groups a Client falls into, in the order the list runs
// (dueSortJoin's keys). The page draws one heading for each run.
const (
	careOnCall  CareGroup = "onCall"
	careLater   CareGroup = "dueLater"
	careOngoing CareGroup = "ongoing"
	careNotYet  CareGroup = "notYet"
	carePast    CareGroup = "past"
)

// CareGroup is where a Client's care stands, as ListItem carries it.
type CareGroup string

// Attention is the one thing most needing someone on a Client, as ListItem
// carries it; empty when nothing does.
type Attention string

// The values Attention takes when something does.
const (
	AttentionGap      Attention = "gap"
	AttentionNoDoula  Attention = "no-doula"
	AttentionReply    Attention = "reply"
	AttentionRequest  Attention = "request"
	AttentionOverdue  Attention = "overdue"
	AttentionUnsigned Attention = "unsigned"
)

const msgInvalidCare = "The care must be empty, inCare, notYet or past."

// The answers ?care= takes beside carePast: careInCare is every Client with an
// open Engagement, the first three care groups together, and careNotYet is the
// group of that name, a Request waiting or no care begun.
const careInCare = "inCare"

func isKnownCare(care string) bool {
	return care == "" || care == careInCare || care == string(careNotYet) || care == string(carePast)
}

// The scopes a list request asks for (scopeFor), bound to scopeExpr.
const (
	scopeCurrent  = "current"
	scopeInCare   = careInCare
	scopeNotYet   = string(careNotYet)
	scopePast     = string(carePast)
	scopeEveryone = "everyone"
)

// fullTermWeeks is the gestational age a due date names, 40w0d, which the
// Practice's on-call start week is counted back from (oncall.WeekStart).
const fullTermWeeks = 40

// The keys dueSortJoin gives a Client with no dated birth, read back by
// careGroupOf. They are years, so a due date, which is a real date, is
// always before them.
const (
	keyBirthUndated  = 4000
	keyEndedFrom     = 5000
	keyOngoing       = 9000
	keyRequestOnly   = 9997
	keyNoWorkYet     = 9998
	keyEndedCareOnly = 9999
)

// careGroupOf is where a Client's care stands, read back from the key
// dueSortJoin gave her. A birth not yet ended is "onCall" once its due date
// is within the weeks the Practice's on-call rule opens before it (start
// week 37 is three weeks), a past-due birth included, and "dueLater" before
// that. This is the Practice's start week alone: an Engagement's own start
// week and the rule that starts on the day an attachment was granted
// (oncall.DeriveWindow) decide when a Doula is on call, not where a Client
// stands in this list. A pregnancy that ended, any other open Engagement,
// and a birth with no due date are "ongoing": she is in care, and nothing
// says she is due later. With no open Engagement she is "notYet" while a
// Request waits or no work has begun, and "past" once her care has ended.
func careGroupOf(sortAt time.Time, today time.Time, startWeek int) CareGroup {
	year := sortAt.Year()
	switch {
	case year == keyBirthUndated:
		return careOngoing
	case year < keyBirthUndated:
		opens := sortAt.AddDate(0, 0, -7*(fullTermWeeks-startWeek))
		if opens.After(today) {
			return careLater
		}
		return careOnCall
	case year < keyOngoing+1 && year >= keyEndedFrom:
		return careOngoing
	case year == keyRequestOnly || year == keyNoWorkYet:
		return careNotYet
	}
	return carePast
}

// scopeFor is which Clients a list request asks for: the care it names,
// everyone, or, by default, the ones in care or with a Request waiting. Owing
// and an unsigned Contract narrow whichever it is.
func scopeFor(req ListRequest) string {
	switch {
	case req.Care != "":
		return req.Care
	case req.All:
		return scopeEveryone
	}
	return scopeCurrent
}

// openCareExpr is whether a Client holds an Engagement that is not completed.
const openCareExpr = `EXISTS (SELECT 1 FROM engagements ce WHERE ce.client_id = c.id AND ce.status <> 'completed')`

// scopeExpr is the list's scope at the placeholder n. In care, not yet and
// past split everyone in three, by the lines careGroupOf draws; current is in
// care or a Request waiting.
func scopeExpr(n int) string {
	return fmt.Sprintf(`($%[1]d::text = '%[5]s'
			   OR ($%[1]d::text = '%[6]s' AND (%[2]s OR %[3]s))
			   OR ($%[1]d::text = '%[7]s' AND %[2]s)
			   OR ($%[1]d::text = '%[8]s' AND NOT %[2]s AND (%[3]s OR NOT %[4]s))
			   OR ($%[1]d::text = '%[9]s' AND NOT %[2]s AND NOT %[3]s AND %[4]s))`,
		n, openCareExpr, pendingRequestExpr, hasWorkExpr, scopeEveryone, scopeCurrent, scopeInCare, scopeNotYet, scopePast)
}

// CareCounts is how many Clients the list's narrowing matches in each care
// group, whichever of them the list was asked for.
type CareCounts struct {
	OnCall   int `json:"onCall"`
	DueLater int `json:"dueLater"`
	Ongoing  int `json:"ongoing"`
	NotYet   int `json:"notYet"`
	Past     int `json:"past"`
}

func (n *CareCounts) add(group CareGroup, clients int) {
	switch group {
	case careOnCall:
		n.OnCall += clients
	case careLater:
		n.DueLater += clients
	case careOngoing:
		n.Ongoing += clients
	case careNotYet:
		n.NotYet += clients
	case carePast:
		n.Past += clients
	}
}

// careGrouper is careGroupOf at the request's instant, by the Practice's own
// on-call start week and changeover.
func careGrouper(ctx context.Context, tx *sql.Tx, practiceID string, now time.Time) (func(sortAt time.Time) CareGroup, error) {
	var startWeek int
	if err := tx.QueryRowContext(ctx, `SELECT on_call_start_week FROM practices WHERE id = $1`, practiceID).Scan(&startWeek); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read on-call start week: %w", err)
	}
	onCallClock, err := practicetimezone.LoadOnCallClock(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read on-call changeover: %w", err)
	}
	today := onCallClock.DayOf(now).Time()
	return func(sortAt time.Time) CareGroup { return careGroupOf(sortAt, today, startWeek) }, nil
}

// attentionExprs are the five things that need someone on a Client, each a
// boolean over the Client alias c, bound at the placeholders now (the
// request's instant), cutoff (overdue.From, NULL for a reader who sees no
// money), staff (the Staff id an ambient contractor is narrowed to, NULL
// for everyone else) and replies (the Staff id whose own Engagements alone
// count for a Message to answer, NULL for an Owner or an Admin: #4590, the
// rule message.AwaitingReplyHandler lists by). The card names the first of them. Each is a count over a correlated scalar subquery and
// not an EXISTS: under the row-level security policy the planner estimates one
// row for every engagements scan, hashes an EXISTS into one scan of the whole
// table, and for the Doula test planned an anti join that read every
// attachment once per Engagement (6.6 s at 5,000 Clients, 2026-12-16). A scalar
// subquery is a SubPlan the planner cannot turn into a join, so it probes by
// client_id and engagement_id once per Client.
type attentionExprs struct {
	reply, gap, noDoula, overdue, unsigned string
}

// gapOnOwnDays is oncall's rule for a gap g on the Engagement ge2: time away
// on days the Doula is not on call for leaves nothing to cover, and a Doula
// with no stretches is on call for every day.
var gapOnOwnDays = `COALESCE((SELECT bool_or(daterange(os.first_day, os.last_day, '[]') && daterange(
				` + practicetimezone.SQLOnCallDay("g.starts_at", "gp") + `,
				` + practicetimezone.SQLOnCallDay("g.ends_at - interval '1 microsecond'", "gp") + `, '[]'))
			FROM engagement_attachments ga
			JOIN on_call_stretches os ON os.attachment_id = ga.id
			JOIN practices gp ON gp.id = os.practice_id
			WHERE ga.engagement_id = ge2.id AND ga.staff_id = g.staff_id AND ga.state = 'granted'), true)`

func attentionFor(now, cutoff, staff, replies int) attentionExprs {
	attachedTo := func(staff int, alias string) string {
		return fmt.Sprintf(`($%[1]d::uuid IS NULL OR EXISTS (SELECT 1 FROM engagement_attachments sa
			WHERE sa.engagement_id = %[2]s.id AND sa.staff_id = $%[1]d::uuid AND sa.state = 'granted'))`, staff, alias)
	}
	scoped := func(alias string) string { return attachedTo(staff, alias) }
	return attentionExprs{
		reply: `(SELECT count(*) FROM engagements re
			WHERE re.client_id = c.id AND re.status <> 'completed' AND ` + attachedTo(replies, "re") + `
			  AND (SELECT m.sender_type::text FROM messages m WHERE m.engagement_id = re.id
			       ORDER BY m.created_at DESC, m.id DESC LIMIT 1) = 'client') > 0`,
		gap: fmt.Sprintf(`(SELECT count(*) FROM engagements ge2
			JOIN engagement_coverage_gaps g ON g.engagement_id = ge2.id
			WHERE ge2.client_id = c.id AND ge2.status <> 'completed' AND `+scoped("ge2")+`
			  AND g.cleared_at IS NULL AND g.covering_staff_id IS NULL AND g.ends_at > $%d::timestamptz
			  AND `+gapOnOwnDays+`) > 0`, now),
		noDoula: `(SELECT count(*) FROM engagements ne2
			WHERE ne2.client_id = c.id AND ` + scoped("ne2") + `
			  AND ` + NoDoulaExpr("ne2", now) + `) > 0`,
		overdue: fmt.Sprintf(`(SELECT count(*) `+owedInvoicesFrom+`
			WHERE ge.client_id = c.id AND `+owedInvoicesWhere+` AND gi.due_at < $%d::timestamptz) > 0`, cutoff),
		unsigned: `(SELECT count(*) FROM engagements ue
			JOIN contracts uc ON uc.engagement_id = ue.id
			WHERE ue.client_id = c.id AND ue.status <> 'completed' AND ` + scoped("ue") + `
			  AND uc.status IN ('draft', 'sent')) > 0`,
	}
}

// attentionArgs are attentionFor's four binds, in its order.
func (f listFilters) attentionArgs() []any {
	var cutoff, staff, replies any
	if !f.overdueFrom.IsZero() {
		cutoff = f.overdueFrom
	}
	if f.attachedStaff != "" {
		staff = f.attachedStaff
	}
	if f.repliesStaff != "" {
		replies = f.repliesStaff
	}
	return []any{f.now, cutoff, staff, replies}
}

// cardFactsQuery reads, for one page of Clients, what the card says beyond
// the row: the five attention flags and the soonest Visit to come. It is
// keyed on the page's ids, so it costs 30 Clients however many the Practice
// holds.
func cardFactsQuery(idCount int) string {
	placeholders := make([]string, idCount)
	for i := range placeholders {
		placeholders[i] = fmt.Sprintf("$%d", i+5)
	}
	a := attentionFor(1, 2, 3, 4)
	return `SELECT c.id::text, ` + strings.Join([]string{a.reply, a.gap, a.noDoula, a.overdue, a.unsigned, pendingRequestExpr}, ", ") + `,
		       (SELECT min(v.scheduled_at) FROM visits v JOIN engagements ve ON ve.id = v.engagement_id
		         WHERE ve.client_id = c.id AND ve.status <> 'completed'
		           AND COALESCE(v.scheduled_end_at, v.scheduled_at) >= $1::timestamptz
		           AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM engagement_attachments va
		                WHERE va.engagement_id = ve.id AND va.staff_id = $3::uuid AND va.state = 'granted')))
		FROM clients c WHERE c.id IN (` + strings.Join(placeholders, ", ") + `)`
}

// attentionOf is the one thing a card says needs someone, the first of these
// in the order a Practice would act on them: cover for a birth, then a
// Client nobody holds, then a Message to answer, then a Request to decide,
// then money late, then a Contract unsigned.
func attentionOf(reply, gap, noDoula, request, overdue, unsigned bool) Attention {
	switch {
	case gap:
		return AttentionGap
	case noDoula:
		return AttentionNoDoula
	case reply:
		return AttentionReply
	case request:
		return AttentionRequest
	case overdue:
		return AttentionOverdue
	case unsigned:
		return AttentionUnsigned
	}
	return ""
}

// attachCardFacts fills Attention and NextVisitAt for every row of list, in
// one query keyed on the page's Client ids, and CareGroup from each row's key
// through groupOf (careGrouper).
func attachCardFacts(ctx context.Context, tx *sql.Tx, list []ListItem, filters listFilters, groupOf func(time.Time) CareGroup) error {
	if len(list) == 0 {
		return nil
	}
	args := filters.attentionArgs()
	for i := range list {
		list[i].CareGroup = groupOf(list[i].sortAt)
		args = append(args, list[i].ClientID)
	}
	rows, err := tx.QueryContext(ctx, cardFactsQuery(len(list)), args...) //nolint:gosec // the query is built from this file's own constants and numeric placeholders; every value rides args
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: read card facts: %w", err)
	}
	defer func() { _ = rows.Close() }()
	type facts struct {
		attention Attention
		nextVisit *time.Time
	}
	byClient := map[string]facts{}
	for rows.Next() {
		var id string
		var reply, gap, noDoula, overdue, unsigned, request bool
		var next sql.NullTime
		if err := rows.Scan(&id, &reply, &gap, &noDoula, &overdue, &unsigned, &request, &next); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("client: scan card facts: %w", err)
		}
		f := facts{attention: attentionOf(reply, gap, noDoula, request, overdue, unsigned)}
		if next.Valid {
			f.nextVisit = &next.Time
		}
		byClient[id] = f
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("client: iterate card facts: %w", err)
	}
	for i := range list {
		f := byClient[list[i].ClientID]
		list[i].Attention, list[i].NextVisitAt = f.attention, f.nextVisit
	}
	return nil
}
