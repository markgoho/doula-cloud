package claim_test

import (
	"encoding/json/jsontext"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

var (
	amountKey   = regexp.MustCompile(`"[A-Za-z]*Cents"`)
	amountWords = regexp.MustCompile(`\$\d[\d,]*(\.\d+)?`)
)

type amountReader struct {
	name     string
	staff    []fixture.StaffOption
	isClosed bool
}

func amountReaders() []amountReader {
	doula := []fixture.StaffOption{fixture.Doula(), fixture.StaffName(doulaName)}
	with := func(more ...fixture.StaffOption) []fixture.StaffOption { return append(more, doula...) }
	return []amountReader{
		{"an Owner", with(fixture.Owner()), false},
		{"an Admin", with(fixture.Admin()), false},
		{"an employed Doula", with(), false},
		{"a contractor Admin", with(fixture.Admin(), fixture.Contractor()), false},
		{"a contractor Doula", with(fixture.Contractor()), true},
	}
}

// reply is a response as it went on the wire.
func (e *env) reply(method, url string, want int, opts ...reqtest.Option) string {
	e.T.Helper()
	all := append([]reqtest.Option{e.SignedIn, reqtest.Header("Idempotency-Key", fmt.Sprintf("amounts-%d", sends.Add(1)))}, opts...)
	return string(reqtest.Expect[jsontext.Value](e.T, method, url, want, all...))
}

// noAmount fails a response that quotes a figure. "$0.00" is the fixed
// wording of the question whether a payer denied a Claim.
func noAmount(t *testing.T, what, body string) {
	t.Helper()
	if found := amountKey.FindString(body); found != "" {
		t.Errorf("%s carries %s: %s", what, found, body)
	}
	for _, found := range amountWords.FindAllString(body, -1) {
		if found != "$0.00" {
			t.Errorf("%s says %s: %s", what, found, body)
		}
	}
	if strings.Contains(body, "below the") {
		t.Errorf("%s compares the charge with the rate: %s", what, body)
	}
}

func wantsAmounts(t *testing.T, reader amountReader, what, body string, keys ...string) {
	t.Helper()
	if reader.isClosed {
		noAmount(t, what, body)
		return
	}
	for _, key := range keys {
		if !strings.Contains(body, key) {
			t.Errorf("%s: no %s: %s", what, key, body)
		}
	}
}

func secondOverTheLimit(pcn string) clearinghouse.RemittedClaim {
	return clearinghouse.RemittedClaim{PatientControlNumber: pcn, PayerClaimNumber: payerNumber, StatusCode: "1", PaidCents: upstateRate, Lines: []clearinghouse.RemittedLine{
		{ControlNumber: "1", PaidCents: upstateRate},
		{ControlNumber: "2", Adjustments: []clearinghouse.Adjustment{{GroupCode: "CO", ReasonCode: limitCode, AmountCents: 12_000}}},
	}}
}

func TestAmounts_AreLeftOutForAContractorOnEveryElectronicResponse(t *testing.T) {
	for _, reader := range amountReaders() {
		t.Run(reader.name, func(t *testing.T) {
			e := newEnvAs(t, reader.staff, fixture.Attached())
			e.charge("T1032", "visit", 100)
			first, second := e.visit("2027-03-01", 45), e.visit("2027-03-02", 45)

			drafted := e.reply(http.MethodPost, e.base(), http.StatusCreated, reqtest.JSON(claim.CreateRequest{VisitIDs: []string{first, second}}))
			wantsAmounts(t, reader, "the draft", drafted, `"chargeCents"`, `"expectedCents"`, `"rateCents"`, "below the", "$84.37")
			v := e.read(testClaimID(t, drafted))
			url := e.base() + "/" + v.ClaimID
			wantsAmounts(t, reader, "the list", e.reply(http.MethodGet, e.base(), http.StatusOK), `"expectedCents"`)
			wantsAmounts(t, reader, "the send", e.reply(http.MethodPost, url+"/send", http.StatusOK, reqtest.JSON(claim.SendRequest{})), `"chargeCents"`)

			e.drain()
			e.remit("TRN-1", secondOverTheLimit(v.PatientControlNumber))
			noAmount(t, "Activity", e.reply(http.MethodGet, e.PracticeURL("/activity"), http.StatusOK))
			paid := e.reply(http.MethodGet, url, http.StatusOK)
			wantsAmounts(t, reader, "the Claim paid in part", paid, `"paidCents"`, "Paid in part ($", "for this service has been reached")
			wantsAmounts(t, reader, "the list paid in part", e.reply(http.MethodGet, e.base(), http.StatusOK), "Paid in part ($")
			for _, part := range []string{`"state":"paid_in_part"`, "Paid in part", visitDay[:4] + "-03-02", "for this service has been reached"} {
				if !strings.Contains(paid, part) {
					t.Errorf("the Claim paid in part lost %q: %s", part, paid)
				}
			}
			if sent := e.read(v.ClaimID); sent.Status != claim.StatusFrozen {
				t.Fatalf("status = %s", sent.Status)
			}

			correction := e.reply(http.MethodPost, url+"/correct", http.StatusOK)
			wantsAmounts(t, reader, "the correction", correction, `"chargeCents"`)
			line := e.read(v.ClaimID).Lines[0]
			wantsAmounts(t, reader, "the line edit",
				e.reply(http.MethodPut, url+"/lines/"+line.LineID, http.StatusOK, reqtest.JSON(map[string]any{"units": 2})), `"expectedCents"`)
			wantsAmounts(t, reader, "the send of the correction", e.reply(http.MethodPost, url+"/send", http.StatusOK, reqtest.JSON(claim.SendRequest{})), `"chargeCents"`)
			if stored := e.count("claim_lines WHERE expected_cents IS NULL OR charge_cents IS NULL"); stored != 0 {
				t.Errorf("%d lines were frozen with no amount", stored)
			}
		})
	}
}

func TestAmounts_AreLeftOutForAContractorOnAPaperAnswerAndInActivity(t *testing.T) {
	for _, reader := range amountReaders() {
		t.Run(reader.name, func(t *testing.T) {
			e := newEnvAs(t, reader.staff, fixture.Attached())
			v := e.mailedInJune()
			url := e.base() + "/" + v.ClaimID

			answered := e.reply(http.MethodPost, url+"/"+stepPaper, http.StatusOK, reqtest.JSON(paperPaid(1000)))
			wantsAmounts(t, reader, "the paper answer", answered, `"paidCents"`, "Paid in part ($10.00")
			if !strings.Contains(answered, "Paid in part") {
				t.Errorf("no standing: %s", answered)
			}
			wantsAmounts(t, reader, "the list", e.reply(http.MethodGet, e.base(), http.StatusOK), "Paid in part ($10.00")
			noAmount(t, "a refusal", e.reply(http.MethodPost, url+"/correct", http.StatusConflict))
			noAmount(t, "Activity", e.reply(http.MethodGet, e.PracticeURL("/activity"), http.StatusOK))

			e.aDayPasses()
			e.paperSaid(v.ClaimID, paperPaid(100_000))
			full := e.reply(http.MethodGet, url, http.StatusOK)
			wantsAmounts(t, reader, "the Claim paid", full, "The payer paid $1000.00 on", "more than expected")
			if !strings.Contains(full, `"state":"paid"`) || !strings.Contains(full, "The payer paid") {
				t.Errorf("no standing: %s", full)
			}
		})
	}
}

func TestAmounts_ARemittanceThatReplacedACallHasNoFigureForAContractor(t *testing.T) {
	for _, reader := range amountReaders() {
		t.Run(reader.name, func(t *testing.T) {
			e := newEnvAs(t, reader.staff, fixture.Attached())
			v := e.undecided()
			e.callSaid(v, claim.AnswerDenied)
			e.aDayPasses()
			e.remit("TRN-D2", paying(v.PatientControlNumber, 500))

			got := e.reply(http.MethodGet, e.base()+"/"+v.ClaimID, http.StatusOK)
			wantsAmounts(t, reader, "the Claim", got, `"sentSince"`, `"paidCents"`)
			if reader.isClosed != strings.Contains(got, `"isRemittance":true`) {
				t.Errorf("a remittance marked = %s", got)
			}
		})
	}
}

func testClaimID(t *testing.T, body string) string {
	t.Helper()
	found := regexp.MustCompile(`"claimId":"([^"]+)"`).FindStringSubmatch(body)
	if found == nil {
		t.Fatalf("no Claim id: %s", body)
	}
	return found[1]
}
