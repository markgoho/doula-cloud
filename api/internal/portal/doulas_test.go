package portal_test

import (
	"net/http"
	"reflect"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// putOn puts a colleague named name on the Engagement with a granted
// Attachment.
func (e *env) putOn(name string) fixture.StaffRecord {
	e.T.Helper()
	doula := e.Colleague(fixture.Doula(), fixture.StaffName(name))
	testdb.SeedGrantedAttachment(e.T, e.DB, e.Engagement.ID, doula.ID)
	return doula
}

func (e *env) requireDoulas(want ...string) {
	e.T.Helper()
	got := []string{}
	for _, doula := range e.detail().Doulas {
		got = append(got, doula.Name)
	}
	if !reflect.DeepEqual(got, append([]string{}, want...)) {
		e.T.Fatalf("doulas = %q, want %q", got, want)
	}
}

func TestDetailDoulas_NamesEveryoneOnHerCareByName(t *testing.T) {
	for _, kind := range []string{fixture.KindBirth, fixture.KindPostpartum} {
		t.Run(kind, func(t *testing.T) {
			e := newEnv(t, fixture.WithEngagement(fixture.Kind(kind)))
			e.putOn("Rowan Ellis")
			e.putOn("lena Vasquez")
			e.putOn("Bethany Kroll")

			e.requireDoulas("Bethany Kroll", "lena Vasquez", "Rowan Ellis")
		})
	}
}

func TestDetailDoulas_IsAnEmptyListWhenNobodyIsOnHerCare(t *testing.T) {
	e := newEnv(t)
	if got := string(e.detailFields()["doulas"]); got != "[]" {
		t.Fatalf("doulas = %s, want []", got)
	}
}

func TestDetailDoulas_LeavesOutWhoeverIsNotOnHerCare(t *testing.T) {
	tests := []struct {
		name string
		seed func(e *env, staffID string)
	}{
		{"an ended Attachment", func(e *env, staffID string) {
			testdb.SeedAttachment(e.T, e.DB, e.Engagement.ID, staffID, "granted", true)
		}},
		{"an accrued Attachment", func(e *env, staffID string) {
			testdb.SeedAttachment(e.T, e.DB, e.Engagement.ID, staffID, "accrued", false)
		}},
		{"an unanswered Offer", func(e *env, staffID string) {
			e.Exec(`INSERT INTO engagement_offers
			            (engagement_id, staff_id, employment_type, amount_cents, client_first_initial, client_area,
			             due_date, state, offered_by, expires_at)
			        VALUES ($1, $2, 'contractor', 45000, 'A', 'North side', '2027-02-14', 'offered', $3, now() + interval '7 days')`,
				e.Engagement.ID, staffID, e.Staff.ID)
		}},
		{"a granted Attachment on another Client's Engagement", func(e *env, staffID string) {
			testdb.SeedGrantedAttachment(e.T, e.DB, e.AnotherEngagement().ID, staffID)
		}},
		{"a deleted login", func(e *env, staffID string) {
			testdb.SeedGrantedAttachment(e.T, e.DB, e.Engagement.ID, staffID)
			e.Exec(`UPDATE staff SET deleted_at = now() WHERE id = $1`, staffID)
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			e := newEnv(t)
			e.putOn("Bethany Kroll")
			absent := e.Colleague(fixture.Doula(), fixture.StaffName("Absent Doula"))
			e.givePicture(absent.ID)
			tt.seed(e, absent.ID)

			e.requireDoulas("Bethany Kroll")
			reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL(picturedVersion), http.StatusNotFound, e.AsClient)
		})
	}
}

// The primary holds the window to a day and the backup from the next, with a
// gap one covers for the other: the response is a name for each and no more.
func TestDetailDoulas_SaysNothingOfWhoIsPrimaryBackupOrOnCall(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement(fixture.DueDate("2027-06-15")))
	primary, backup := e.putOn("Rowan Ellis"), e.putOn("Bethany Kroll")
	e.Exec(`INSERT INTO on_call_stretches (practice_id, attachment_id, first_day, last_day)
	        SELECT e.practice_id, ea.id, CASE WHEN ea.staff_id = $2 THEN date '2027-06-09' END, CASE WHEN ea.staff_id = $1 THEN date '2027-06-08' END
	          FROM engagement_attachments ea JOIN engagements e ON e.id = ea.engagement_id
	         WHERE ea.staff_id IN ($1, $2)`, primary.ID, backup.ID)
	e.Exec(`INSERT INTO engagement_coverage_gaps (engagement_id, staff_id, covering_staff_id, starts_at, ends_at, created_by)
	        VALUES ($1, $2, $3, '2027-06-05T20:00:00Z', '2027-06-06T04:00:00Z', $2)`, e.Engagement.ID, primary.ID, backup.ID)

	if got, want := string(e.detailFields()["doulas"]), `[{"name":"Bethany Kroll"},{"name":"Rowan Ellis"}]`; got != want {
		t.Fatalf("doulas = %s, want %s", got, want)
	}
	body := strings.ToLower(string(reqtest.ExpectBody(t, http.MethodGet, e.engagementURL(""), http.StatusOK, e.AsClient)))
	for _, told := range []string{primary.ID, backup.ID, "primary", "backup", "oncall", "on_call", "attached", "2027-06-08", "2027-06-09"} {
		if strings.Contains(body, told) {
			t.Fatalf("the Client is told %q: %s", told, body)
		}
	}
}

func TestDetailDoulas_ADoulaWithNoVisitYetHasAPictureSheCanRead(t *testing.T) {
	e := newEnv(t)
	doula := e.putOn("Rowan Ellis")
	e.givePicture(doula.ID)
	stranger := fixture.Client(t, e.DB, e.Practice, fixture.WithPortalLogin())

	want := []portal.Doula{{Name: "Rowan Ellis", Picture: picturedVersion}}
	if got := e.detail().Doulas; !reflect.DeepEqual(got, want) {
		t.Fatalf("doulas = %+v, want %+v", got, want)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL(picturedVersion), http.StatusOK, e.AsClient)
	reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL(picturedVersion), http.StatusForbidden, e.As(stranger))

	e.Exec(`UPDATE engagement_attachments SET ended_at = now(), ended_by = staff_id, ended_reason = 'taken_off' WHERE staff_id = $1`, doula.ID)

	e.requireDoulas()
	reqtest.ExpectStatus(t, http.MethodGet, e.pictureURL(picturedVersion), http.StatusNotFound, e.AsClient)
}

func TestDetailDoulas_AnotherClientIsRefused(t *testing.T) {
	e := newEnv(t)
	e.putOn("Rowan Ellis")
	stranger := fixture.Client(t, e.DB, e.Practice, fixture.WithPortalLogin())

	body := reqtest.ExpectBody(t, http.MethodGet, e.engagementURL(""), http.StatusForbidden, e.As(stranger))
	if strings.Contains(string(body), "Rowan") {
		t.Fatalf("the refusal names a Doula: %s", body)
	}
}
