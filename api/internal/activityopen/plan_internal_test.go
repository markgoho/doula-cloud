package activityopen

import (
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clientkey"
	"doula-cloud/api/internal/testdb"
)

// maxResolverSubplans is the ceiling on each of Resolve's reads (#3623):
// they run under the reader's RLS on invoices, contracts, claims and
// visits, the tables whose policies 00266 and 00267 found inlined into
// every read.
// Measured 2026-12-16: 0 to 11 for each, 19 for the staff names, whose
// policy the feed's own actor join already carries.
const maxResolverSubplans = 20

func TestResolve_EachReadPlansSmall(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Resolver Plan Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "resolver-plan-owner", []string{"owner"}, "employee")
	contractorID := testdb.SeedContractorAtPractice(t, db, practiceID, "resolver-plan-contractor")
	_, engagementID := testdb.SeedNamedEngagement(t, db, practiceID, "Plan Client", "resolver-plan@example.com")
	ids := []string{engagementID}

	for who, staffID := range map[string]string{"the Owner": ownerID, "a contractor": contractorID} {
		tx := db.BeginAs(t, testdb.Practice(practiceID), testdb.Staff(staffID))
		for name, query := range map[string]string{
			"engagements": engagementsQuery, "erased clients": erasedClientsQuery, "current contracts": currentContractsQuery,
			"plans": plansQuery, "invoices": invoicesQuery, "visits": visitsQuery, "superbills": superbillQuery,
			"claims": claimsQuery, "requests": requestsQuery, "staff": staffQuery, "names": namesQuery,
			"client keys": clientkey.KeysQuery, "absorbed records": client.AbsorbedQuery,
		} {
			if p := testdb.ExplainPlan(t, tx, who+" reading "+name, query, []any{ids}); p.Subplans > maxResolverSubplans {
				t.Errorf("%s reading %s plans %d subplans, ceiling %d", who, name, p.Subplans, maxResolverSubplans)
			}
		}
		_ = tx.Rollback()
	}
}
