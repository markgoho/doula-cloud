package client_test

import (
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// TestListHandler_ContractorNeverReadsAnotherContractorsFee proves the fee on
// a Clients card is the reader's own, on both read paths (GET and POST
// /clients/list): contractors A and B share one Engagement at different
// agreed fees, and B alone holds a second Engagement. A reads her own fee
// on the shared one and never B's, and B's solo Engagement is absent from
// her list. B reads her own fees, so the check is not an empty-result pass.
func TestListHandler_ContractorNeverReadsAnotherContractorsFee(t *testing.T) {
	const (
		feeA = int64(45000)
		feeB = int64(60000)
	)
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "staff-owner-for-fee-isolation", []string{doulaRole}, "employee")
	const uidA = "contractor-fee-isolation-a"
	const uidB = "contractor-fee-isolation-b"
	staffA := testdb.SeedContractorAtPractice(t, db, practiceID, uidA)
	staffB := testdb.SeedContractorAtPractice(t, db, practiceID, uidB)

	_, sharedEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Shared Fee Client", "fee-shared@example.com", "active")
	seedGrantedAttachmentWithFee(t, db, sharedEngagement, staffA, feeA)
	seedGrantedAttachmentWithFee(t, db, sharedEngagement, staffB, feeB)
	soloClient, soloEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Solo Fee Client", "fee-solo@example.com", "active")
	seedGrantedAttachmentWithFee(t, db, soloEngagement, staffB, feeB)

	feesByEngagement := func(items []client.ListItem) map[string]*int64 {
		out := map[string]*int64{}
		for _, item := range items {
			for _, line := range item.OpenEngagements {
				out[line.EngagementID] = line.FeeCents
			}
		}
		return out
	}

	reads := map[string]func(srvURL, session string) []client.ListItem{
		"GET": func(srvURL, session string) []client.ListItem {
			resp := authedGet(t, session, srvURL+"/api/practices/"+practiceID+"/clients?all=true")
			defer resp.Body.Close()
			return reqtest.Decode[client.ListResponse](t, resp).Items
		},
		"POST": func(srvURL, session string) []client.ListItem {
			return listByName(t, srvURL, session, practiceID, client.ListRequest{})
		},
	}

	for name, read := range reads {
		t.Run(name, func(t *testing.T) {
			srvA, sessionA := newServer(t, db, uidA)
			defer srvA.Close()
			itemsA := read(srvA.URL, sessionA)
			for _, item := range itemsA {
				if item.ClientID == soloClient {
					t.Fatalf("A's list holds B's solo Client: %+v", item)
				}
			}
			feesA := feesByEngagement(itemsA)
			if got, ok := feesA[sharedEngagement]; !ok || got == nil || *got != feeA {
				t.Fatalf("A's fee on the shared Engagement = %v (present=%v), want %d, never B's %d", got, ok, feeA, feeB)
			}
			if _, ok := feesA[soloEngagement]; ok {
				t.Fatalf("A's rollup holds B's solo Engagement %q: %v", soloEngagement, feesA)
			}
			for id, fee := range feesA {
				if fee != nil && *fee == feeB {
					t.Fatalf("A reads B's fee %d on Engagement %q", feeB, id)
				}
			}

			srvB, sessionB := newServer(t, db, uidB)
			defer srvB.Close()
			feesB := feesByEngagement(read(srvB.URL, sessionB))
			for _, id := range []string{sharedEngagement, soloEngagement} {
				if got := feesB[id]; got == nil || *got != feeB {
					t.Fatalf("B's fee on Engagement %q = %v, want %d", id, got, feeB)
				}
			}
		})
	}
}
