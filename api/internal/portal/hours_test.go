package portal_test

import (
	"encoding/json/jsontext"
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/doulacolor"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// The Client and the person they share care with read the same hours, with no
// money and no Visit's type in them.
func TestHoursHandler_TheClientAndTheirSupportPersonReadTheSameHours(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement(fixture.Kind(fixture.KindPostpartum)))
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	support := e.As(fixture.SupportPerson(t, e.DB, e.Engagement, "Alex Rivera", false))
	read := func(as reqtest.Option) portal.HoursResponse {
		t.Helper()
		return reqtest.Expect[portal.HoursResponse](t, http.MethodGet, e.engagementURL("/hours"), http.StatusOK, as)
	}
	if got := read(e.AsClient); len(got.Balances) != 0 || len(got.Visits) != 0 {
		t.Fatalf("with no Contract, hours = %+v", got)
	}
	testdb.SeedSignedHours(t, e.DB, e.Engagement.ID, 1440, 480, 4500, 5500)
	e.Exec(`INSERT INTO visits (engagement_id, staff_id, scheduled_at, duration_minutes) VALUES
		($1, $2, '2026-06-10T15:00:00Z', 240), ($1, $2, '2026-06-12T03:00:00Z', 480), ($1, $2, '2026-06-14T15:00:00Z', NULL)`,
		e.Engagement.ID, e.Staff.ID)

	e.giveColor(e.Staff.ID)
	for name, as := range map[string]reqtest.Option{"the Client": e.AsClient, "the Support Person": support} {
		got := read(as)
		want := []carehours.Balance{
			{Kind: carehours.Daytime, BoughtMinutes: 1440, UsedMinutes: 240, LeftMinutes: 1200},
			{Kind: carehours.Overnight, BoughtMinutes: 480, UsedMinutes: 480},
		}
		if !slices.Equal(got.Balances, want) || len(got.Visits) != 2 || got.Visits[0].Kind != carehours.Overnight || got.Visits[0].DoulaName != doulaName || got.Visits[0].DoulaColor != doulacolor.Plum {
			t.Errorf("%s reads %+v, want %+v and two Visits", name, got, want)
		}
		fields := reqtest.Expect[map[string]jsontext.Value](t, http.MethodGet, e.engagementURL("/hours"), http.StatusOK, as)
		if len(fields) != 3 {
			t.Errorf("%s is sent %v, want balances, ended and visits alone", name, fields)
		}
	}
}
