package superbill_test

import (
	"encoding/json/v2"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

const (
	priceLabel = "Contract price: "
	sixHundred = "$600.00"
)

func (e *env) choose(id string) superbill.DraftView {
	e.T.Helper()
	return reqtest.Expect[superbill.DraftView](e.T, http.MethodPut, e.linesURL(id), http.StatusOK, e.SignedIn,
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{chargedLine()}, IncludeContractPrice: true}))
}

func chargedLine() superbill.LineRequest {
	line := goodLine()
	line.ChargeCents = 1000
	units := 1
	line.Units = &units
	return line
}

func (e *env) chosenDraft() superbill.DraftView {
	e.T.Helper()
	return e.choose(e.startDraft().SuperbillID)
}

func contractLines(lines []string) []string {
	return slices.DeleteFunc(slices.Clone(lines), func(l string) bool { return !strings.HasPrefix(l, "Contract price") })
}

type refusalBody struct {
	Message string            `json:"message"`
	Details map[string]string `json:"details"`
}

func readRefusal(t *testing.T, body []byte) refusalBody {
	t.Helper()
	var refusal refusalBody
	if err := json.Unmarshal(body, &refusal); err != nil {
		t.Fatal(err)
	}
	return refusal
}

// databaseRefuses checks that the database itself turns down statement, whose
// only parameter is the Superbill.
func (e *env) databaseRefuses(superbillID, statement string) {
	e.T.Helper()
	if _, err := e.DB.Admin.ExecContext(e.T.Context(), statement, superbillID); err == nil {
		e.T.Errorf("%s succeeded, want the database to refuse it", statement)
	}
}

func wantContractPriceRefused(t *testing.T, status int, body []byte, message string) {
	t.Helper()
	refusal := readRefusal(t, body)
	if status != http.StatusConflict || refusal.Message != message || refusal.Details[superbill.DetailContractPrice] == "" {
		t.Fatalf("status %d refusal %+v, want 409 %q", status, refusal, message)
	}
}

// expectRefused checks that both choosing the price and issuing a draft that
// already chose it are refused, and that no document is made.
func (e *env) expectRefused(chosenID, message string) {
	e.T.Helper()
	resp := reqtest.Do(e.T, http.MethodPut, e.linesURL(chosenID), e.SignedIn, //nolint:bodyclose // ReadBody closes the body
		reqtest.JSON(superbill.ReplaceLinesRequest{Lines: []superbill.LineRequest{chargedLine()}, IncludeContractPrice: true}))
	status := resp.StatusCode
	wantContractPriceRefused(e.T, status, reqtest.ReadBody(e.T, resp), message)
	status, body := e.issueWith(chosenID, issueKey)
	wantContractPriceRefused(e.T, status, body, message)
	view := reqtest.Expect[superbill.DraftView](e.T, http.MethodGet, e.base()+"/"+chosenID, http.StatusOK, e.SignedIn)
	if view.Status != superbill.StatusDraft || view.ContractPrice != nil || view.ContractPriceRefusal != message || !view.IncludeContractPrice {
		e.T.Fatalf("view = %+v, want a draft that chose the price and says %q", view, message)
	}
	if got := e.replace(chosenID, chargedLine()); got.IncludeContractPrice {
		e.T.Fatal("the choice is still on after it was taken off")
	}
	if got := e.issueWithKey(chosenID, otherKey); got.Status != superbill.StatusIssued {
		e.T.Fatalf("status = %s, want it issued without the price", got.Status)
	}
	if lines := contractLines(e.pdfLines(chosenID)); len(lines) != 0 {
		e.T.Fatalf("the PDF prints %q", lines)
	}
}

func (e *env) medicaid() {
	e.T.Helper()
	e.Exec(`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, effective_from)
		VALUES ($1, $2, 'medicaid_ffs', 'NY', '2027-01-01')`, e.Practice.ID, e.Engagement.ID)
}

func TestContractPrice_IsOffUntilChosen(t *testing.T) {
	e := newEnv(t)
	e.byHand("check", 40000, firstDay)

	draft := e.startDraft()
	if draft.IncludeContractPrice || draft.ContractPrice == nil || *draft.ContractPrice != (superbill.ContractPrice{PriceCents: 100000, NotPaidCents: 60000}) {
		t.Fatalf("draft = %+v, want the price offered and not chosen", draft)
	}
	e.replace(draft.SuperbillID, chargedLine())
	got := e.issue(draft.SuperbillID)

	if got.IncludeContractPrice || got.ContractPrice != nil {
		t.Fatalf("issued = %+v, want no Contract price", got)
	}
	if lines := contractLines(e.pdfLines(draft.SuperbillID)); len(lines) != 0 {
		t.Fatalf("the PDF prints %q", lines)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE diff ? 'contractPriceCents'`); n != 0 {
		t.Fatalf("%d Activity entries name a price nobody chose", n)
	}
}

func TestContractPrice_IsPrintedUnderTheTotalPaidAndFrozenAtIssue(t *testing.T) {
	e := newPortalEnv(t)
	first := e.byHand("check", 40000, firstDay)
	draft := e.chosenDraft()
	e.byHand("check", 10000, "2027-03-02")
	live := reqtest.Expect[superbill.PreviewResponse](t, http.MethodGet, e.base()+"/"+draft.SuperbillID+"/check", http.StatusOK, e.SignedIn)
	if p := live.Draft.ContractPrice; !live.Draft.IncludeContractPrice || p == nil || p.NotPaidCents != 50000 {
		t.Fatalf("check = %+v, want the live 50000 not paid", live.Draft)
	}

	e.issue(draft.SuperbillID)

	before := e.pdfLines(draft.SuperbillID)
	total := slices.Index(before, "Total paid for the whole course of care: $500.00")
	if total < 0 {
		t.Fatalf("no total in %q", before)
	}
	wantLines(t, before[total+1:total+3], priceLabel+"$1,000.00", "Contract price not paid: $500.00")
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT (diff->>'contractPriceCents')::int FROM activity WHERE action = 'superbill_issued'`); got != 100000 {
		t.Fatalf("Activity contractPriceCents = %d, want 100000", got)
	}

	e.byHand("check", 20000, "2027-03-03")
	e.undo("refund", first, -500, today)
	e.Exec(`UPDATE contracts SET status = 'voided', voided_at = now() WHERE engagement_id = $1`, e.Engagement.ID)
	e.medicaid()
	e.wantFrozenEverywhere(draft.SuperbillID, before)
	view := reqtest.Expect[superbill.DraftView](t, http.MethodGet, e.base()+"/"+draft.SuperbillID, http.StatusOK, e.SignedIn)
	if view.ContractPrice == nil || view.ContractPrice.NotPaidCents != 50000 || view.ContractPriceRefusal != "" {
		t.Fatalf("issued view = %+v, want the frozen 50000", view)
	}
}

func TestContractPrice_TheUnpaidPartIsThePriceLessTheTotalPrinted(t *testing.T) {
	for name, c := range map[string]struct {
		seed func(e *env)
		want string
	}{
		"paid in full": {func(e *env) { e.byHand("cash", 100000, firstDay) }, "$0.00"},
		"a Refund is no longer paid": {func(e *env) {
			e.undo("refund", e.byHand("cash", 100000, firstDay), -25000, today)
		}, "$250.00"},
		"a reversed Payment never was": {func(e *env) {
			e.byHand("cash", 40000, firstDay)
			e.undo("reversal", e.byHand("check", 60000, firstDay), -60000, today)
		}, sixHundred},
		"written off and void Invoices are not paid": {func(e *env) {
			e.byHand("cash", 40000, firstDay)
			for _, status := range []string{"uncollectible", "void"} {
				e.Exec(`UPDATE invoices SET status = $2::invoice_status, paid_at = NULL WHERE id = $1`, e.invoice(), status)
			}
		}, sixHundred},
		"an earlier Contract with nothing kept on it": {func(e *env) {
			e.undo("refund", e.byHand("cash", 30000, firstDay), -30000, today)
			e.replaceContract(100000)
			e.byHandOnSigned(40000)
		}, sixHundred},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			c.seed(e)
			draft := e.chosenDraft()

			e.issue(draft.SuperbillID)

			wantLines(t, contractLines(e.pdfLines(draft.SuperbillID)), priceLabel+"$1,000.00", "Contract price not paid: "+c.want)
		})
	}
}

// replaceContract voids the Engagement's Contract and signs another.
func (e *env) replaceContract(cents int64) {
	e.T.Helper()
	e.Exec(`UPDATE contracts SET status = 'voided', voided_at = now() WHERE engagement_id = $1`, e.Engagement.ID)
	e.Exec(`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at)
		VALUES ($1, 'signed', 'Second prose', $2, now(), now())`, e.Engagement.ID, cents)
}

func (e *env) byHandOnSigned(cents int64) {
	e.T.Helper()
	e.Exec(`WITH i AS (INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, paid_at, billing_mode)
			SELECT $1, id, 'paid', $3, 'usd', 'INV-TEST', now(), now(), 'by_hand' FROM contracts WHERE engagement_id = $2 AND status = 'signed' RETURNING id)
		INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, method) SELECT id, $3, $4, 'manual', 'cash' FROM i`,
		e.Practice.ID, e.Engagement.ID, cents, time.Date(2027, 3, 2, 0, 0, 0, 0, time.UTC))
}

func TestContractPrice_IsRefusedWhereItWouldNotBeTrue(t *testing.T) {
	for name, c := range map[string]struct {
		change  func(e *env)
		message string
	}{
		"the Contract is voided": {func(e *env) {
			e.Exec(`UPDATE contracts SET status = 'voided', voided_at = now() WHERE engagement_id = $1`, e.Engagement.ID)
		}, superbill.MsgNoContractPrice},
		"the new Contract is not signed": {func(e *env) {
			e.replaceContract(100000)
			e.Exec(`UPDATE contracts SET status = 'sent', signed_at = NULL WHERE engagement_id = $1 AND status = 'signed'`, e.Engagement.ID)
		}, superbill.MsgNoContractPrice},
		"money is on an earlier Contract":  {func(e *env) { e.replaceContract(100000) }, superbill.MsgPaidElsewhere},
		"more was paid than the price":     {func(e *env) { e.byHand("cash", 70000, firstDay) }, superbill.MsgPaidPastPrice},
		"Medicaid is a Payer on some date": {func(e *env) { e.medicaid() }, superbill.MsgMedicaidContractPrice},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.byHand("check", 40000, firstDay)
			draft := e.chosenDraft()
			c.change(e)

			e.expectRefused(draft.SuperbillID, c.message)
		})
	}
}

func TestContractPrice_TheDatabaseKeepsItWithTheChoice(t *testing.T) {
	e := newEnv(t)
	e.byHand("check", 40000, firstDay)
	draft := e.chosenDraft()
	refused := func(statement string) { t.Helper(); e.databaseRefuses(draft.SuperbillID, statement) }
	refused(`UPDATE superbills SET contract_price_cents = 1 WHERE id = $1`)
	refused(`UPDATE superbills SET status = 'issued' WHERE id = $1`)
	refused(`UPDATE superbills SET status = 'issued', amount_paid_cents = 40000, contract_price_cents = 39999 WHERE id = $1`)

	e.issue(draft.SuperbillID)

	refused(`UPDATE superbills SET contract_price_cents = 200000 WHERE id = $1`)
	refused(`UPDATE superbills SET contract_price_cents = NULL, include_contract_price = false WHERE id = $1`)
}
