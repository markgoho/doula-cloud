package offer

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/pagecursor"
)

// inboxGroup is one read of her Offers. The three named ones (#4359) are
// parts of her page, each with its own states, order and cursor; the
// unnamed one is every Offer, newest sent first. No key is a due date or
// anything else about a Client, so each cursor may be in a URL (#4011).
type inboxGroup struct {
	name     string
	states   []State
	sortAt   string
	isOldest bool
}

var inboxGroups = []inboxGroup{
	{sortAt: "o.offered_at"},
	{name: "to-answer", states: live, sortAt: "o.expires_at", isOldest: true},
	{name: "work", states: []State{StateAccepted}, sortAt: "o.decided_at"},
	{
		name:   "closed",
		states: []State{StateDeclined, StateWithdrawn, StateSuperseded, StateExpired},
		sortAt: "COALESCE(o.decided_at, o.expires_at)",
	},
}

// filter is the WHERE and ORDER BY of the group's read, over $2 and $3 as
// the cursor, $4 as the limit and $6 as the instant.
func (g inboxGroup) filter() string {
	compare, direction := "<", "DESC"
	if g.isOldest {
		compare, direction = ">", "ASC"
	}
	var states string
	if len(g.states) > 0 {
		quoted := make([]string, len(g.states))
		for i, s := range g.states {
			quoted[i] = `'` + string(s) + `'`
		}
		states = ` AND offer_state_at(o.state, o.expires_at, $6) IN (` + strings.Join(quoted, `, `) + `)`
	}
	return states +
		` AND ($2::timestamptz IS NULL OR (` + g.sortAt + `, o.id) ` + compare + ` ($2::timestamptz, $3::uuid))` +
		` ORDER BY ` + g.sortAt + ` ` + direction + `, o.id ` + direction +
		` LIMIT $4`
}

func (g inboxGroup) encode(at time.Time, id string) string {
	if g.name == "" {
		return encodeCursor(at, id)
	}
	return pagecursor.EncodeKeyed(g.name, []string{pagecursor.TimeKey(at)}, id)
}

func (g inboxGroup) decode(raw string) (cursor, error) {
	if g.name == "" {
		return decodeCursor(raw)
	}
	keyed, err := pagecursor.DecodeKeyed(raw, g.name)
	if err != nil {
		return cursor{}, fmt.Errorf("offer: decode cursor: %w", err)
	}
	at, err := pagecursor.ParseTimeKey(strings.Join(keyed.Keys, ""))
	if err != nil {
		return cursor{}, fmt.Errorf("offer: decode cursor: %w", err)
	}
	return cursor{at: at, offerID: keyed.ID}, nil
}

// parseInbox reads ?group= and ?cursor=, writing its own 400 for a group
// there is none of and for a cursor the group did not make.
func parseInbox(w http.ResponseWriter, r *http.Request) (inboxGroup, *cursor, bool) {
	name := r.URL.Query().Get("group")
	i := slices.IndexFunc(inboxGroups, func(g inboxGroup) bool { return g.name == name })
	if i < 0 {
		apierr.WriteError(w, "Unknown group", http.StatusBadRequest)
		return inboxGroup{}, nil, false
	}
	after, ok := parseCursor(w, r, inboxGroups[i].decode)
	return inboxGroups[i], after, ok
}
