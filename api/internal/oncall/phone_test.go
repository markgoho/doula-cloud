package oncall_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const doulaPhone = "+15855550142"

func newPhoneEnv(t *testing.T) *env {
	t.Helper()
	e := newEnv(t, dueOn("2026-10-10"))
	e.Exec(`UPDATE staff SET phone = $1 WHERE id = $2`, doulaPhone, e.Doula.ID)
	return e
}

// phonesRead is the number of the birth's Doula as who reads it on the roster
// and on the Engagement's panel. isRosterOnly is for a reader the panel
// refuses.
func (e *env) phonesRead(who fixture.Signer, isRosterOnly bool) (roster, panel string) {
	e.T.Helper()
	read := reqtest.Expect[oncall.RosterResponse](e.T, http.MethodGet, e.rosterURL(octFirst, octFirst), http.StatusOK, e.As(who))
	for _, row := range read.Windows {
		if row.EngagementID == e.Birth.ID {
			for _, h := range row.Tonight.Holders {
				if h.StaffID == e.Doula.ID {
					roster = h.Phone
				}
			}
		}
	}
	if isRosterOnly {
		reqtest.ExpectStatus(e.T, http.MethodGet, e.panelURL(), http.StatusNotFound, e.As(who))
		return roster, ""
	}
	for _, d := range reqtest.Expect[oncall.EngagementOnCall](e.T, http.MethodGet, e.panelURL(), http.StatusOK, e.As(who)).Doulas {
		if d.StaffID == e.Doula.ID {
			panel = d.Phone
		}
	}
	return roster, panel
}

func TestPhone_IsReadOnlyWithinReach(t *testing.T) {
	e := newPhoneEnv(t)
	onTheBirth := func(who fixture.StaffRecord) fixture.StaffRecord {
		testdb.SeedGrantedAttachment(t, e.DB, e.Birth.ID, who.ID)
		return who
	}
	cases := []struct {
		name         string
		who          fixture.StaffRecord
		want         string
		isRosterOnly bool
	}{
		{"an Owner", e.Staff, doulaPhone, false},
		{"an Admin of the Practice", e.Colleague(fixture.Admin()), doulaPhone, false},
		{"an employed Doula on the birth", onTheBirth(e.Colleague()), doulaPhone, false},
		{"an employed Doula not on the birth", e.Colleague(), "", false},
		{"a contractor on the birth", onTheBirth(e.Colleague(fixture.Contractor())), doulaPhone, false},
		{"a contractor not on the birth", e.Colleague(fixture.Contractor()), "", true},
		{"the Doula whose number it is", e.Doula, "", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			roster, panel := e.phonesRead(tc.who, tc.isRosterOnly)
			if roster != tc.want || panel != tc.want {
				t.Fatalf("read %q on the roster and %q on the panel, want %q", roster, panel, tc.want)
			}
		})
	}
}

// An Attachment that is not granted, or has ended, is not sharing a birth.
func TestPhone_AnEndedAttachmentGivesNoNumber(t *testing.T) {
	e := newPhoneEnv(t)
	left := e.Colleague()
	testdb.SeedGrantedAttachment(t, e.DB, e.Birth.ID, left.ID)
	e.Exec(`UPDATE engagement_attachments SET ended_at = now(), ended_by = attached_by, ended_reason = 'taken_off' WHERE staff_id = $1`, left.ID)

	if roster, panel := e.phonesRead(left, false); roster != "" || panel != "" {
		t.Fatalf("read %q and %q after coming off the birth", roster, panel)
	}
}

func TestPhone_SomeoneOutsideThePracticeIsRefusedTheRead(t *testing.T) {
	e := newPhoneEnv(t)
	elsewhere := fixture.Staff(t, e.DB, fixture.Practice(t, e.DB, fixture.PracticeName("Elsewhere")))
	client := fixture.Client(t, e.DB, e.Practice, fixture.WithPortalLogin())
	for name, who := range map[string]fixture.Signer{"a Doula at another Practice": elsewhere, "a Client": client} {
		for _, url := range []string{e.rosterURL(octFirst, octFirst), e.panelURL()} {
			resp := reqtest.Get(t, url, e.As(who))
			body := string(reqtest.ReadBody(t, resp))
			if resp.StatusCode < 400 || strings.Contains(body, doulaPhone) {
				t.Errorf("%s got %d: %s", name, resp.StatusCode, body)
			}
			_ = resp.Body.Close()
		}
	}
}

// A contractor at two Practices has one number, and each Practice's Owner
// reads it there. A Doula at the second Practice who shares no birth with the
// contractor there reads none.
func TestPhone_AContractorAtTwoPracticesIsReadByEachOwner(t *testing.T) {
	e := newPhoneEnv(t)
	second := fixture.Practice(t, e.DB, fixture.PracticeName("Second Practice"))
	owner := fixture.Staff(t, e.DB, second, fixture.Owner())
	colleague := fixture.Staff(t, e.DB, second)
	e.Exec(`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type)
	        VALUES ($1, $2, ARRAY['doula']::practice_role[], 'contractor')`, second.ID, e.Doula.ID)
	birth := fixture.Engagement(t, e.DB, second, fixture.NewClient(), fixture.Status(fixture.StatusActive),
		fixture.DueDate("2026-10-10"), fixture.WithDoula(e.Doula))
	url := e.URL("/api/practices/" + second.ID + "/engagements/" + birth.ID + "/on-call")

	if roster, _ := e.phonesRead(e.Staff, false); roster != doulaPhone {
		t.Errorf("the first Owner read %q", roster)
	}
	for _, tc := range []struct {
		who  fixture.StaffRecord
		want string
	}{{owner, doulaPhone}, {colleague, ""}} {
		panel := reqtest.Expect[oncall.EngagementOnCall](t, http.MethodGet, url, http.StatusOK, e.As(tc.who))
		if got := panel.Doulas[0].Phone; got != tc.want {
			t.Errorf("%s read %q at the second Practice, want %q", tc.who.Name, got, tc.want)
		}
	}
}
