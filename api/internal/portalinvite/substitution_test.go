package portalinvite_test

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/testdb"
)

const maya = "Maya"

// TestSubstitutedAccess_NeedsNameAndEmailBothChanged reads the rule against
// the values access was accepted with (#4318).
func TestSubstitutedAccess_NeedsNameAndEmailBothChanged(t *testing.T) {
	s := newInviteScene(t, fixture.WithClient(fixture.ClientName(maya), fixture.ClientEmail("maya@example.com"), fixture.WithPortalLogin()))
	their := s.Engagement.Client
	tx := s.DB.BeginAs(t, testdb.Practice(s.Practice.ID))
	defer func() { _ = tx.Rollback() }()

	for _, c := range []struct {
		name, given, family, email string
		ends                       bool
	}{
		{"nothing changed", maya, "", "maya@example.com", false},
		{"capitals only", "maya ", "", "MAYA@example.com", false},
		{"name only", "Nadia", "", "maya@example.com", false},
		{"email only", maya, "", "nadia@example.com", false},
		{"given name and email", "Nadia", "", "nadia@example.com", true},
		{"family name and email taken away", maya, "Haddad", "", true},
	} {
		sub, err := portalinvite.SubstitutedAccess(t.Context(), tx, []string{their.ID}, c.given, c.family, c.email)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		wantLogins, wantEngagements := []string{}, []string{}
		if c.ends {
			wantLogins, wantEngagements = []string{their.PortalUID}, []string{s.Engagement.ID}
		}
		if !slices.Equal(sub.Logins, wantLogins) || !slices.Equal(sub.EngagementIDs, wantEngagements) {
			t.Errorf("%s: ends %v on %v, want %v on %v", c.name, sub.Logins, sub.EngagementIDs, wantLogins, wantEngagements)
		}
	}
}
