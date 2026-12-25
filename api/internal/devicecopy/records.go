package devicecopy

import (
	"bytes"
	"context"
	"encoding/json/jsontext"
	"fmt"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/handoff"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/visit"
)

// maxEngagements bounds how many Engagements one RecordsHandler answer reads.
const maxEngagements = 30

// RecordsResponse is what a device reads ahead of one Practice (#1931).
type RecordsResponse struct {
	Answers []RecordedAnswer `json:"answers"`
}

// RecordedAnswer is what a GET of Path answers the same caller.
type RecordedAnswer struct {
	Path   string         `json:"path"`
	Status int            `json:"status"`
	Body   jsontext.Value `json:"body,omitzero"`
}

// pathValues are the wildcards of one route, as the mux would have set them.
type pathValues map[string]string

type readAhead struct {
	route   string
	handler http.Handler
	// none is the refusal that says there is nothing yet, such as a plan nobody
	// has started. It is an answer the device keeps too.
	none int
}

const (
	practiceRoute   = "/api/practices/{practiceId}"
	engagementRoute = practiceRoute + "/engagements/{engagementId}"
	clientRoute     = practiceRoute + "/clients/{clientId}"
	planRoute       = engagementRoute + "/plans/{planType}"
)

func engagementReads() []readAhead {
	return []readAhead{
		{route: engagementRoute, handler: engagement.DetailHandler()},
		{route: engagementRoute + "/visits", handler: visit.ListHandler()},
		{route: engagementRoute + "/messages", handler: message.ListHandler()},
		{route: engagementRoute + "/on-call", handler: oncall.EngagementHandler()},
		{route: engagementRoute + "/handoff-notes", handler: handoff.ListHandler()},
	}
}

// recordsRules is far above the app's own pace, one read of a Practice in
// fifteen minutes, and stops a loop: this is the heaviest read a Doula makes.
var recordsRules = []ratelimit.Rule{ratelimit.SessionCookieRule(30, time.Hour)}

// RecordsHandler answers, in one request, the reads a doula's screens make of
// the Engagements the caller is on whose care has not ended. Each answer comes
// from the handler its own route is mounted with, so what a reader is not shown
// there is not here either. A read that is refused is left out. A Client's notes
// are not here: each reading of them is recorded for the Owner (#3995), and
// nobody has read what a device fetched by itself.
func RecordsHandler() apierr.Endpoint[RecordsResponse] {
	ofEngagement := engagementReads()
	detail := readAhead{route: clientRoute, handler: client.DetailHandler()}
	list := readAhead{route: practiceRoute + "/clients?mine=true", handler: client.ListHandler()}
	// Who a Visit written with no signal may be for: an Owner or an Admin is asked.
	assignees := readAhead{route: engagementRoute + "/visit-assignees", handler: visit.AssigneesHandler()}
	plan := readAhead{route: planRoute, handler: plans.GetInstanceHandler(), none: http.StatusNotFound}
	return staffauth.HandlerOf(func(w apierr.Reply[RecordsResponse], r *http.Request, c staffauth.Call) {
		if !ratelimit.Enforce(w, r, c.Tx, "staff_device_records", recordsRules) {
			return
		}
		attached, err := inCare(r.Context(), c)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		run := recording{ctx: r.Context(), answers: []RecordedAnswer{}}
		if len(attached) > 0 {
			run.read(list, pathValues{"practiceId": c.PracticeID})
		}
		seen := map[string]bool{}
		for _, e := range attached {
			values := pathValues{"practiceId": c.PracticeID, "engagementId": e.EngagementID, "clientId": e.ClientID}
			for _, each := range ofEngagement {
				run.read(each, values)
			}
			if c.Reader.IsOwnerOrAdmin() {
				run.read(assignees, values)
			}
			for _, planType := range []string{string(activity.TargetBirthPlan), string(activity.TargetCarePlan)} {
				values["planType"] = planType
				run.read(plan, values)
			}
			if seen[e.ClientID] {
				continue
			}
			seen[e.ClientID] = true
			run.read(detail, values)
		}
		if run.failed {
			// coverage:ignore reason: DB query failure inside a handler, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, RecordsResponse{Answers: run.answers})
	})
}

// inCare is the Engagements the caller is on whose care has not ended: the ones
// before a birth first, the soonest due ahead of the rest, then the newest birth.
func inCare(ctx context.Context, c staffauth.Call) ([]Engagement, error) {
	rows, err := c.Tx.QueryContext(ctx,
		`SELECT e.id, e.client_id
		   FROM engagement_attachments ea
		   JOIN engagements e ON e.id = ea.engagement_id
		   JOIN clients c ON c.id = e.client_id
		  WHERE ea.staff_id = $1 AND ea.state = 'granted'
		    AND e.practice_id = $2 AND c.standing = 'live' AND e.status <> 'completed'
		  ORDER BY e.pregnancy_ended_on DESC NULLS FIRST, e.due_date, e.id
		  LIMIT $3`,
		c.StaffID, c.PracticeID, maxEngagements)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("devicecopy: read engagements in care: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []Engagement
	for rows.Next() {
		var e Engagement
		if err := rows.Scan(&e.EngagementID, &e.ClientID); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("devicecopy: scan engagement in care: %w", err)
		}
		out = append(out, e)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("devicecopy: iterate engagements in care: %w", err)
	}
	return out, nil
}

// recording runs reads one after another on the request's own transaction and
// collects what each answered.
type recording struct {
	ctx     context.Context
	answers []RecordedAnswer
	failed  bool
}

func (run *recording) read(each readAhead, values pathValues) {
	if run.failed {
		// coverage:ignore reason: follows a DB query failure, not exercised by unit tests
		return
	}
	path := each.route
	for wildcard, value := range values {
		path = strings.ReplaceAll(path, "{"+wildcard+"}", value)
	}
	r, err := http.NewRequestWithContext(run.ctx, http.MethodGet, path, http.NoBody)
	if err != nil {
		// coverage:ignore reason: path is built from a constant route and database ids
		run.failed = true
		return
	}
	for wildcard, value := range values {
		r.SetPathValue(wildcard, value)
	}
	answer := answerWriter{header: http.Header{}, status: http.StatusOK}
	each.handler.ServeHTTP(&answer, r)
	switch {
	case answer.status >= http.StatusInternalServerError:
		// coverage:ignore reason: DB query failure inside a handler, not exercised by unit tests
		run.failed = true
	case answer.status == http.StatusOK || answer.status == each.none:
		run.answers = append(run.answers, RecordedAnswer{Path: path, Status: answer.status, Body: answer.body.Bytes()})
	}
}

type answerWriter struct {
	header http.Header
	status int
	body   bytes.Buffer
}

func (a *answerWriter) Header() http.Header { return a.header }

func (a *answerWriter) WriteHeader(status int) { a.status = status }

func (a *answerWriter) Write(b []byte) (int, error) {
	return a.body.Write(b) //nolint:wrapcheck // implements http.ResponseWriter over a buffer, which never fails
}
