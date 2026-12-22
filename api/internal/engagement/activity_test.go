package engagement_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// seedActivity writes one entry about the Engagement.
func (e *env) seedActivity(action activity.EngagementAction, actor activity.Actor) {
	e.T.Helper()
	testdb.SeedActivity(e.T, e.DB, e.Practice.ID, activity.SubjectEngagement, e.Engagement.ID, string(action), actor)
}

// activityAs reads the Engagement's entries on the Practice's Activity as who.
func (e *env) activityAs(who fixture.StaffRecord) []activityfeed.PracticeEntry {
	e.T.Helper()
	return reqtest.Expect[activityfeed.PracticeListResponse](e.T, http.MethodGet,
		e.PracticeURL("/activity?engagement="+e.Engagement.ID), http.StatusOK, e.As(who)).Items
}

// entryOf is the one entry of action who reads, and fails unless there is
// exactly one, with the actor's name and a time.
func (e *env) entryOf(who fixture.StaffRecord, action activity.EngagementAction, actorName string) activityfeed.PracticeEntry {
	e.T.Helper()
	var found []activityfeed.PracticeEntry
	for _, entry := range e.activityAs(who) {
		if entry.Action == string(action) {
			found = append(found, entry)
		}
	}
	if len(found) != 1 || found[0].ActorName != actorName || found[0].CreatedAt.IsZero() || found[0].Facts == nil {
		e.T.Fatalf("%s entries = %+v, want one by %q with a time and its facts", action, found, actorName)
	}
	return found[0]
}

// assertDoulaEntry fails unless who reads one entry of action, by
// actorName, that names doulaName.
func (e *env) assertDoulaEntry(who fixture.StaffRecord, action activity.EngagementAction, actorName, doulaName string) {
	e.T.Helper()
	if got := e.entryOf(who, action, actorName).Facts.Values["attachedStaffName"]; got != doulaName {
		e.T.Fatalf("%s names %v, want %q", action, got, doulaName)
	}
}

// actionsSeen is the set of actions who reads.
func (e *env) actionsSeen(who fixture.StaffRecord) map[string]bool {
	e.T.Helper()
	seen := map[string]bool{}
	for _, item := range e.activityAs(who) {
		seen[item.Action] = true
	}
	return seen
}

// TestEngagementActivity_WhoSeesWhichEntries is ADR-0008's read table
// for its Activity, as amended by #282: an Owner and an employee Doula see
// every entry, money included, since employment type -- not role -- is the
// boundary; a contractor sees neither Invoice/payment nor the Practice's
// Contract price, per "her own agreed fee only ... never the Practice's
// price", while her own Offer acceptance and the Contract's own lifecycle
// (#972: no longer in the money set) stay visible. Staff still see a
// void request and its refusal: this is a Client-portal filter, not a
// Staff one (#1096). And a Birth Plan row stays on the Practice's own
// Activity after a loss, which the portal leaves out (#2219).
func TestEngagementActivity_WhoSeesWhichEntries(t *testing.T) {
	staff, client, system := "staff", "client", "system"
	type entry struct {
		action activity.EngagementAction
		by     string
	}
	cases := []struct {
		name      string
		viewer    []fixture.StaffOption
		attached  bool
		seeded    []entry
		afterLoss bool
		want      []activity.EngagementAction
	}{
		{
			name:   "an Owner sees every entry, money included",
			viewer: []fixture.StaffOption{fixture.Owner()},
			seeded: []entry{{activity.ActionEngagementCreated, staff}, {activity.ActionInvoiceRaised, staff}, {activity.ActionInvoicePaid, client}},
			want:   []activity.EngagementAction{activity.ActionEngagementCreated, activity.ActionInvoiceRaised, activity.ActionInvoicePaid},
		},
		{
			name:   "an employee Doula sees money entries the same as an Owner",
			viewer: []fixture.StaffOption{fixture.Doula()},
			seeded: []entry{
				{activity.ActionEngagementCreated, staff}, {activity.ActionVisitLogged, staff}, {activity.ActionInvoiceRaised, staff},
				{activity.ActionInvoicePaid, system}, {activity.ActionContractSent, staff}, {activity.ActionContractPriced, staff},
			},
			want: []activity.EngagementAction{
				activity.ActionEngagementCreated, activity.ActionVisitLogged, activity.ActionInvoiceRaised,
				activity.ActionInvoicePaid, activity.ActionContractSent, activity.ActionContractPriced,
			},
		},
		{
			name:     "a contractor sees no Invoice, payment or Practice price",
			viewer:   []fixture.StaffOption{fixture.Contractor()},
			attached: true,
			seeded: []entry{
				{activity.ActionOfferAccepted, staff}, {activity.ActionContractSigned, client},
				{activity.ActionContractPriced, staff}, {activity.ActionInvoicePaid, system},
			},
			want: []activity.EngagementAction{activity.ActionOfferAccepted, activity.ActionContractSigned},
		},
		{
			name:   "an Owner sees a void request and its refusal",
			viewer: []fixture.StaffOption{fixture.Owner()},
			seeded: []entry{{activity.ActionContractVoidRequested, staff}, {activity.ActionContractVoidDeclined, staff}},
			want:   []activity.EngagementAction{activity.ActionContractVoidRequested, activity.ActionContractVoidDeclined},
		},
		{
			name:      "an Owner sees every Birth Plan row after a loss",
			viewer:    []fixture.StaffOption{fixture.Owner()},
			afterLoss: true,
			seeded: func() []entry {
				var out []entry
				for _, a := range activity.BirthPlanActions() {
					out = append(out, entry{a, staff})
				}
				return out
			}(),
			want: activity.BirthPlanActions(),
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, signedInAs(tc.viewer...), withEngagement(fixture.Status(fixture.StatusActive)))
			if tc.attached {
				testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, e.Staff.ID)
			}
			if tc.afterLoss {
				e.Exec(`UPDATE engagements SET birth_outcome = 'loss', pregnancy_ended_on = '2027-03-04'::date WHERE id = $1`, e.Engagement.ID)
			}
			for _, s := range tc.seeded {
				actor := activity.StaffActor(e.Staff.ID)
				switch s.by {
				case client:
					actor = activity.ClientActor(e.Engagement.Client.ID)
				case system:
					actor = activity.SystemActor()
				}
				e.seedActivity(s.action, actor)
			}

			got := e.actionsSeen(e.Staff)

			if len(got) != len(tc.want) {
				t.Fatalf("saw %v, want exactly %v", got, tc.want)
			}
			for _, a := range tc.want {
				if !got[string(a)] {
					t.Fatalf("saw %v, want exactly %v", got, tc.want)
				}
			}
		})
	}
}
