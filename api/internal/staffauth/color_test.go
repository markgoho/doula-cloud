package staffauth_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/doulacolor"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

func (e *env) colorURL(staffID string) string {
	return e.PracticeURL("/staff/" + staffID + "/color")
}

func (e *env) setColor(staffID string, color doulacolor.Color, want int) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.colorURL(staffID), want, e.SignedIn, reqtest.JSON(staffauth.ColorRequest{Color: color}))
}

func (e *env) sessionColors() []staffauth.ColorReference {
	e.T.Helper()
	return reqtest.Expect[staffauth.PracticeSessionResponse](e.T, http.MethodGet, e.PracticeURL("/session"), http.StatusOK, e.SignedIn).Colors
}

func TestUpdateColorHandler_SetsAndClearsForAnOwnerAndAnAdmin(t *testing.T) {
	for name, role := range map[string]fixture.StaffOption{"an Owner": fixture.Owner(), "an Admin": fixture.Admin()} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, signedInAs(role))
			doula := e.Colleague()
			ownerDoula := e.Colleague(fixture.Roles(ownerRole, doulaRole))

			e.setColor(doula.ID, doulacolor.BoldTeal, http.StatusOK)
			e.setColor(ownerDoula.ID, doulacolor.BoldTeal, http.StatusOK)
			if got := e.sessionColors(); len(got) != 2 || got[0].Color != doulacolor.BoldTeal || got[1].Color != doulacolor.BoldTeal {
				t.Fatalf("session colors = %+v, want the two Doulas sharing one", got)
			}
			for _, m := range e.roster("").Members {
				if m.StaffID == doula.ID && m.Color != doulacolor.BoldTeal {
					t.Fatalf("roster color = %q, want bold-teal", m.Color)
				}
			}

			e.setColor(doula.ID, "", http.StatusOK)
			e.setColor(doula.ID, "", http.StatusOK)
			if got := e.sessionColors(); len(got) != 1 || got[0].StaffID != ownerDoula.ID {
				t.Fatalf("session colors = %+v, want only the other Doula's", got)
			}

			history := e.history(doula.ID, "").Items
			if len(history) != 2 {
				t.Fatalf("history = %+v, want the pick and the clear, and nothing for the repeat", history)
			}
			cleared, picked := history[0], history[1]
			if picked.Action != "color_changed" || picked.PreviousColor != "" || picked.Color != doulacolor.BoldTeal || picked.ActorName != e.Staff.Name {
				t.Fatalf("picked = %+v", picked)
			}
			if cleared.PreviousColor != doulacolor.BoldTeal || cleared.Color != "" {
				t.Fatalf("cleared = %+v", cleared)
			}
		})
	}
}

func TestUpdateColorHandler_Refuses(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	doula := e.Colleague()
	admin := e.Colleague(fixture.Admin())
	elsewhere := fixture.Staff(t, e.DB, fixture.Practice(t, e.DB))

	e.setColor(admin.ID, doulacolor.Teal, http.StatusConflict)
	e.setColor(elsewhere.ID, doulacolor.Teal, http.StatusNotFound)
	reqtest.ExpectStatus(t, http.MethodPut, e.colorURL(doula.ID), http.StatusBadRequest, e.SignedIn, reqtest.JSON(`not an object`))
	refused := apierrtest.Expect(t, http.MethodPut, e.colorURL(doula.ID), http.StatusBadRequest, e.SignedIn, reqtest.JSON(staffauth.ColorRequest{Color: "red"}))
	if refused.Details["color"] != staffauth.MsgColorNeeded {
		t.Fatalf("details = %v, want the color field told what to do", refused.Details)
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM practice_memberships WHERE color IS NOT NULL`); got != 0 {
		t.Fatalf("%d Memberships have a color, want none", got)
	}
}

func TestUpdateColorHandler_RefusesADoula(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	e.setColor(e.Staff.ID, doulacolor.Teal, http.StatusForbidden)
}

// A person at two Practices has a color at each, and neither sees the other's.
func TestUpdateColorHandler_IsKeptPerPractice(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	doula := e.Colleague(fixture.Contractor())
	other := fixture.Practice(t, e.DB)
	e.Exec(`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type, color)
		VALUES ($1, $2, '{doula}', 'contractor', 'plum')`, other.ID, doula.ID)

	if got := e.sessionColors(); len(got) != 0 {
		t.Fatalf("session colors = %+v, want none of the other Practice's", got)
	}
	e.setColor(doula.ID, doulacolor.Slate, http.StatusOK)
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT color::text FROM practice_memberships WHERE practice_id = $1`, other.ID); got != "plum" {
		t.Fatalf("the other Practice's color = %q, want plum still", got)
	}
}

// The Go set and the database's are one set.
func TestDoulaColors_MatchTheEnum(t *testing.T) {
	db := testdb.New(t)
	stored := testdb.Column[string](t, db.Admin, `SELECT unnest(enum_range(NULL::doula_color))::text`)
	if len(stored) != len(doulacolor.All()) {
		t.Fatalf("enum = %v, Go = %v", stored, doulacolor.All())
	}
	for i, c := range doulacolor.All() {
		if stored[i] != string(c) {
			t.Errorf("color %d = %q in the database, %q in Go", i, stored[i], c)
		}
	}
}
