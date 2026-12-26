package oncall

import (
	"context"
	"database/sql"
	"doula-cloud/api/internal/practicetimezone"
	"errors"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
)

// EngagementOnCall is one Engagement's on-call panel: its window or the
// stated reason it has none, the rule that decides it, each Doula on the
// birth with her stretches, and every gap in the window that has not
// been cleared.
type EngagementOnCall struct {
	Window         *Window           `json:"window,omitzero"`
	NoWindowReason NoWindowReason    `json:"noWindowReason,omitempty"`
	Rule           RuleView          `json:"rule"`
	Doulas         []EngagementDoula `json:"doulas"`
	Gaps           []Gap             `json:"gaps"`
	// Tonight says who holds the birth for the rest of the on-call day
	// (#2755), by the roster's own tonightOf over the same Doulas, window and
	// gaps. Absent where today is outside the birth's days.
	Tonight *Tonight `json:"tonight,omitzero"`
}

// EngagementGlance is one Engagement's on-call window and who holds the
// birth tonight (#2755), for the Engagement read: the same derivation the
// on-call panel makes. Window is nil where the Engagement has none, and
// Tonight where today is outside its days. A birth nobody is on yet is
// derived as though a Doula were put on it today, as the roster does.
func EngagementGlance(ctx context.Context, tx *sql.Tx, practiceID, engagementID string) (*Window, *Tonight, error) {
	settings, err := loadPracticeSettings(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	now := clock.Now(ctx)
	today := string(settings.clock.DayOf(now))
	found, err := loadEngagements(ctx, tx, practiceID, settings, oneEngagementFilter(engagementID, today))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	if len(found) == 0 || found[0].window == nil {
		return nil, nil, nil
	}
	e := found[0]
	from, to := e.window.Bounds(settings.clock)
	gaps, err := loadLiveGaps(ctx, tx, []string{e.id}, from, to)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	return e.window, tonightFor(e, settings.clock, now, gaps[e.id]), nil
}

// oneEngagementFilter is the one read of a single Engagement that both the
// Engagement read's glance and the on-call panel make, so they derive the
// same window and tonight: a birth nobody is on is derived as though a
// Doula were put on it today.
func oneEngagementFilter(engagementID, today string) engagementsFilter {
	return engagementsFilter{engagementID: engagementID, unattendedOn: today}
}

// tonightFor is tonightOf for the one day the Practice is on at now.
func tonightFor(e engagementOnCall, clk practicetimezone.OnCallClock, now time.Time, gaps []Gap) *Tonight {
	today := string(clk.DayOf(now))
	return tonightOf(e, rosterQuery{rng: Window{Start: today, End: today}, today: today, now: now}, clk, gaps)
}

// otherBirthsHeldTonight counts, per Doula, the births other than
// engagementID that she holds tonight, each by tonightOf over that birth's
// own days and live gaps. It reads the whole Practice's live births, not
// only the ones the caller is attached to: what comes back is a count, and
// the panel leaves out a colleague's for a contractor.
func otherBirthsHeldTonight(ctx context.Context, tx *sql.Tx, practiceID string, settings practiceSettings, now time.Time, engagementID string) (map[string]int, error) {
	engagements, err := loadEngagements(ctx, tx, practiceID, settings, engagementsFilter{})
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	today := string(settings.clock.DayOf(now))
	var live []engagementOnCall
	var ids []string
	for _, e := range engagements {
		if e.id != engagementID && e.window != nil && today >= e.window.Start && today <= e.window.End {
			live = append(live, e)
			ids = append(ids, e.id)
		}
	}
	gaps, err := loadLiveGaps(ctx, tx, ids, now, settings.clock.End(practicetimezone.Day(today)))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	held := map[string]int{}
	for _, e := range live {
		if t := tonightFor(e, settings.clock, now, gaps[e.id]); t != nil {
			for _, h := range t.Holders {
				held[h.StaffID]++
			}
		}
	}
	return held, nil
}

// RuleView is the rule in force and where it came from. Overridden is
// true where the Engagement carries its own start rule; Practice is the
// rule it goes back to.
type RuleView struct {
	Settings
	Overridden bool     `json:"overridden"`
	Practice   Settings `json:"practice"`
}

// EngagementDoula is one Doula with an open, granted Attachment on the
// birth. Stretches is what was stated for her, empty where she is on call for
// the whole window; OnCall is the days she is actually on call, empty where
// there is no window or every stretch misses it.
type EngagementDoula struct {
	StaffID   string    `json:"staffId"`
	Name      string    `json:"name"`
	Stretches []Stretch `json:"stretches"`
	OnCall    []Window  `json:"onCall"`
	// OtherBirthsTonight is how many other births she holds tonight, by
	// the same tonightOf the panel's own Tonight is made with: on call
	// for it, or covering a gap on it. A count only (#3028), and absent for
	// a contractor reading a colleague, as the roster's AtOnce is (#3047).
	OtherBirthsTonight *int `json:"otherBirthsTonight,omitzero"`
	// Phone is the Doula's own number, present only for a reader
	// phonesInReach gives it to.
	Phone string `json:"phone,omitempty"`
}

// oneEngagement is one Engagement and its Practice's settings, as the on-call
// panel and the preview of its start rule both read them. live is empty where
// the Engagement is not a birth still in care.
type oneEngagement struct {
	kind, status string
	overridden   bool
	settings     practiceSettings
	live         []engagementOnCall
}

// readOneEngagement reads the Engagement in the path, answering the refusal
// itself and reporting false where this reader may not read it.
func readOneEngagement(w http.ResponseWriter, r *http.Request, c staffauth.Call) (oneEngagement, bool) {
	canAccess, err := c.Reader.CanAccessEngagement(r.Context(), c.Tx, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return oneEngagement{}, false
	}

	var read oneEngagement
	err = c.Tx.QueryRowContext(r.Context(),
		`SELECT kind::text, status::text, on_call_start_rule IS NOT NULL
		   FROM engagements WHERE id = $1 AND practice_id = $2`,
		c.EngagementID, c.PracticeID,
	).Scan(&read.kind, &read.status, &read.overridden)
	switch {
	case errors.Is(err, sql.ErrNoRows) || (err == nil && !canAccess):
		apierr.WriteError(w, MsgEngagementGone, http.StatusNotFound)
		return oneEngagement{}, false
	case err != nil:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return oneEngagement{}, false
	}

	read.settings, err = loadPracticeSettings(r.Context(), c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return oneEngagement{}, false
	}
	today := string(read.settings.clock.DayOf(clock.Now(r.Context())))
	read.live, err = loadEngagements(r.Context(), c.Tx, c.PracticeID, read.settings, oneEngagementFilter(c.EngagementID, today))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return oneEngagement{}, false
	}
	return read, true
}

// EngagementHandler reads one Engagement's on-call panel. Mounted
// AnyStaff and refused here, as every Engagement-scoped read is, with
// Reader.CanAccessEngagement: a contractor not on the birth gets the
// same 404 an Engagement at another Practice gets.
//
// Must be mounted behind staffauth.Middleware.
func EngagementHandler() apierr.Endpoint[EngagementOnCall] {
	return staffauth.HandlerOf(func(w apierr.Reply[EngagementOnCall], r *http.Request, c staffauth.Call) {
		read, ok := readOneEngagement(w, r, c)
		if !ok {
			return
		}
		settings := read.settings
		resp := EngagementOnCall{
			Rule:   RuleView{Settings: settingsOf(settings.rule), Overridden: read.overridden, Practice: settingsOf(settings.rule)},
			Doulas: []EngagementDoula{},
			Gaps:   []Gap{},
		}

		if len(read.live) == 0 {
			// Not a live birth with anyone granted: DeriveWindow says which.
			_, resp.NoWindowReason = DeriveWindow(WindowInput{Kind: read.kind, Status: read.status})
			w.JSON(http.StatusOK, resp)
			return
		}

		e := read.live[0]
		resp.Rule.Settings = settingsOf(e.rule)
		resp.Window, resp.NoWindowReason = e.window, e.reason
		var ids []string
		for _, d := range e.doulas {
			ids = append(ids, d.staffID)
		}
		phones, err := phonesInReach(r.Context(), c, ids)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		for _, d := range e.doulas {
			row := EngagementDoula{StaffID: d.staffID, Name: d.name, Stretches: d.stretches, OnCall: []Window{}, Phone: phones[d.staffID]}
			if e.window != nil {
				row.OnCall = e.window.Held(d.stretches)
			}
			resp.Doulas = append(resp.Doulas, row)
		}
		if e.window != nil {
			from, to := e.window.Bounds(settings.clock)
			gaps, err := loadLiveGaps(r.Context(), c.Tx, []string{e.id}, from, to)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if g := gaps[e.id]; g != nil {
				resp.Gaps = reasonsFor(c, g)
			}
			now := clock.Now(r.Context())
			resp.Tonight = tonightFor(e, settings.clock, now, resp.Gaps)
			held, err := otherBirthsHeldTonight(r.Context(), c.Tx, c.PracticeID, settings, now, e.id)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			for i := range resp.Doulas {
				id := resp.Doulas[i].StaffID
				if c.Reader.IsAmbientContractor() && id != c.StaffID {
					continue
				}
				count := held[id]
				resp.Doulas[i].OtherBirthsTonight = &count
			}
		}
		w.JSON(http.StatusOK, resp)
	}, staffauth.EngagementID())
}
