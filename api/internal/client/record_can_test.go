package client_test

import (
	"testing"

	"doula-cloud/api/internal/client"
)

func TestDetailHandler_CanFollowsTheRulesOfTheRoutesItNames(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)

	cases := []struct {
		name string
		uid  string
		want client.RecordCan
	}{
		{ownerRole, c.OwnerUID, client.RecordCan{ChangeDetails: true, StartWork: true, Join: true}},
		{adminRole, c.AdminUID, client.RecordCan{ChangeDetails: true, StartWork: true, Join: true}},
		{castEmployee, c.EmployeeUID, client.RecordCan{ChangeDetails: true, StartWork: true}},
		{castAttached, c.AttachedUID, client.RecordCan{ChangeDetails: true}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := c.detailOf(t, tc.uid, f.ClientID).Can
			if got == nil || *got != tc.want {
				t.Fatalf("can = %+v, want %+v", got, tc.want)
			}
		})
	}
}

func TestDetailHandler_CanIsFalseOnEveryCountForAnErasedClient(t *testing.T) {
	c := newCast(t)
	erased := c.seedPerson(t, person{Given: givenCamille, Family: familyBoyd})
	if _, err := c.DB.Admin.ExecContext(t.Context(), `UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id = $1`, erased); err != nil {
		t.Fatalf("erase: %v", err)
	}

	got := c.detailOf(t, c.OwnerUID, erased).Can
	if got == nil || *got != (client.RecordCan{}) {
		t.Fatalf("can = %+v, want nothing", got)
	}
}
