package contracts_test

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/fixture"
)

// TestListContracts_BillableIsWhatHasSomethingLeftToBill proves the view New
// Invoice reads (#4728): signed Contracts, by Client, less those an Invoice
// has billed whole. A void Invoice bills nothing, and one written off still
// counts.
func TestListContracts_BillableIsWhatHasSomethingLeftToBill(t *testing.T) {
	const view = "?view=billable"
	e := newEnv(t, signedInAs(fixture.Owner()))
	named := func(name string) fixture.EngagementOption {
		return fixture.NewClient(fixture.ClientName(name))
	}
	_, wren := e.seedListed(statusSigned, listBase, named("Wren"))
	_, anne := e.seedListed(statusSigned, listBase, named("Anne"))
	_, billed := e.seedListed(statusSigned, listBase, named("Bea"))
	e.seedListed(statusSent, listBase)
	e.seedListed(statusVoided, listBase)
	e.seedInvoice(anne, "INV-1", 0)
	e.seedInvoice(billed, "INV-2", 0)
	e.Exec(`UPDATE invoices SET amount_cents = $2, status = 'uncollectible' WHERE contract_id = $1`, billed, listAmount)

	out := e.list(view)
	if !slices.Equal(ids(out), []string{anne, wren}) || out.Total != 2 {
		t.Fatalf("billable = %v (total %d), want Anne then Wren", ids(out), out.Total)
	}
	if got := *out.Items[0].UnbilledCents; got != listAmount-5000 {
		t.Errorf("Anne's left to bill = %d, want %d", got, listAmount-5000)
	}
	if got := *out.Items[1].UnbilledCents; got != listAmount {
		t.Errorf("Wren's left to bill = %d, want %d", got, listAmount)
	}

	e.Exec(`UPDATE invoices SET status = 'void' WHERE contract_id = $1`, billed)
	if out := e.list(view); !slices.Equal(ids(out), []string{anne, billed, wren}) {
		t.Errorf("billable once void = %v, want Bea's back between them", ids(out))
	}
}

// TestListContracts_CurrentLeavesOutOnlyAVoidedOne proves what New Invoice's
// search reads (#4728): a Client whose Contract is not signed is found too.
func TestListContracts_CurrentLeavesOutOnlyAVoidedOne(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	named := func(name string) fixture.EngagementOption {
		return fixture.NewClient(fixture.ClientName(name))
	}
	_, signed := e.seedListed(statusSigned, listBase, named("Wren"))
	_, sent := e.seedListed(statusSent, listBase, named("Anne"))
	e.seedListed(statusVoided, listBase, named("Bea"))

	if out := e.list("?view=current"); !slices.Equal(ids(out), []string{sent, signed}) {
		t.Fatalf("current = %v, want Anne's then Wren's", ids(out))
	}
}
