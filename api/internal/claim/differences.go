package claim

import (
	"cmp"
	"database/sql"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/payerrates"
)

// What makes a difference recurring (#3703): the same rule, payer, code and
// direction on this many Claims in the window. One Practice can be wrong about
// its own Claims, so it needs more of them than two Practices do.
const (
	recurringDays              = 90
	recurringClaims            = 3
	recurringPractices         = 2
	recurringClaimsOnePractice = 6
	codeOther                  = "another code"
)

// DifferenceRule names a rule in rules.json.
type DifferenceRule struct {
	ID   string `json:"id"`
	Rule string `json:"rule"`
}

// DifferenceAmount is one set of amounts and codes the payer answered with.
type DifferenceAmount struct {
	Region        string   `json:"region"`
	ExpectedCents *int     `json:"expectedCents,omitempty"`
	SettledCents  int64    `json:"settledCents"`
	AtLeast       bool     `json:"atLeast,omitzero"`
	Codes         []string `json:"codes"`
	Claims        int      `json:"claims"`
}

// RecurringDifference is a payer settling a service differently from what the
// named rules expected, on enough Claims to doubt the rules.
type RecurringDifference struct {
	PayerID       string             `json:"payerId"`
	PayerName     string             `json:"payerName"`
	ProcedureCode string             `json:"procedureCode"`
	Compared      Comparison         `json:"compared"`
	Rules         []DifferenceRule   `json:"rules"`
	Claims        int                `json:"claims"`
	Practices     int                `json:"practices"`
	LastOn        string             `json:"lastOn"`
	Amounts       []DifferenceAmount `json:"amounts"`
}

// Differences is the whole comparison. It names no Practice, Client or Claim:
// what it holds goes in a public GitHub issue.
type Differences struct {
	Since      string                `json:"since"`
	Lines      int                   `json:"lines"`
	CannotTell int                   `json:"cannotTell"`
	NoRule     int                   `json:"noRule"`
	Recurring  []RecurringDifference `json:"recurring"`
}

// DifferencesHandler compares what payers settled in the last 90 days with
// what the rules expected. It reads and writes nothing.
func DifferencesHandler(db *sql.DB, auth *internalauth.Guard) apierr.Endpoint[Differences] {
	return apierr.Respond(func(w apierr.Reply[Differences], r *http.Request) {
		if !auth.Require(w, r) {
			return
		}
		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		since := clock.Now(r.Context()).AddDate(0, 0, -recurringDays)
		all, err := loadSettlements(r.Context(), tx, since)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		found := recurring(all)
		found.Since = since.UTC().Format(time.DateOnly) // utcday:ignore: the comparison crosses Practices, so no one Practice's day applies
		w.JSON(http.StatusOK, found)
	})
}

// rulesBehind is every rule a settled line speaks against: the one its denial
// code names, or the ones that set the rate. A line paid what the other region
// pays speaks against the rules that chose the region.
func (s settlement) rulesBehind() []payerrates.ShownRule {
	if named := payerrates.RulesAgainst(s.payerID, s.serviceID, s.codes); len(named) > 0 {
		return named
	}
	if s.paid+s.patient == 0 {
		return nil
	}
	rules := payerrates.RateRules(s.payerID, s.serviceID, s.region)
	if payer, ok := payerrates.Must().Payer(s.payerID); ok && payer.PaysElsewhere(s.serviceID, s.region, s.paid+s.patient) {
		return append(payerrates.RegionRules(s.payerID, s.serviceID, s.region), rules...)
	}
	return rules
}

type tally struct {
	RecurringDifference
	claims, practices map[int64]bool
	amountClaims      []map[int64]bool
}

func recurring(all []settlement) Differences {
	out := Differences{Lines: len(all), Recurring: []RecurringDifference{}}
	tallies := map[string]*tally{}
	for _, s := range all {
		compared, _, atLeast := s.compare()
		if s.paid+s.patient == 0 {
			compared, atLeast = PaidLess, false
		}
		switch compared {
		case PaidLess, PaidMore:
		case AsExpected:
			continue
		case CannotTell:
			out.CannotTell++
			continue
		}
		rules := s.rulesBehind()
		if len(rules) == 0 {
			out.NoRule++
			continue
		}
		ids := make([]string, 0, len(rules))
		for _, rule := range rules {
			ids = append(ids, rule.ID)
		}
		key := strings.Join([]string{s.payerID, s.procedure, string(compared), strings.Join(ids, ",")}, "|")
		t, ok := tallies[key]
		if !ok {
			t = &tally{claims: map[int64]bool{}, practices: map[int64]bool{}}
			t.PayerID, t.ProcedureCode, t.Compared = s.payerID, s.procedure, compared
			if payer, known := payerrates.Must().Payer(s.payerID); known {
				t.PayerName = payer.Name
			}
			for _, rule := range rules {
				t.Rules = append(t.Rules, DifferenceRule{ID: rule.ID, Rule: rule.Rule})
			}
			tallies[key] = t
		}
		t.add(s, atLeast)
	}
	for _, t := range tallies {
		t.Claims, t.Practices = len(t.claims), len(t.practices)
		if (t.Claims >= recurringClaims && t.Practices >= recurringPractices) || t.Claims >= recurringClaimsOnePractice {
			for i := range t.Amounts {
				t.Amounts[i].Claims = len(t.amountClaims[i])
			}
			out.Recurring = append(out.Recurring, t.RecurringDifference)
		}
	}
	slices.SortFunc(out.Recurring, func(a, b RecurringDifference) int {
		return cmp.Or(cmp.Compare(a.PayerID, b.PayerID), cmp.Compare(a.ProcedureCode, b.ProcedureCode),
			cmp.Compare(a.Rules[0].ID, b.Rules[0].ID), cmp.Compare(a.Compared, b.Compared))
	})
	return out
}

func (t *tally) add(s settlement, atLeast bool) {
	t.claims[s.claim], t.practices[s.practice] = true, true
	t.LastOn = max(t.LastOn, s.receivedOn)
	amount := DifferenceAmount{Region: s.region, ExpectedCents: s.expected, SettledCents: s.paid + s.patient, AtLeast: atLeast, Codes: publicCodes(s.codes)}
	at := slices.IndexFunc(t.Amounts, func(have DifferenceAmount) bool { return have.isSame(amount) })
	if at < 0 {
		at = len(t.Amounts)
		t.Amounts, t.amountClaims = append(t.Amounts, amount), append(t.amountClaims, map[int64]bool{})
	}
	t.amountClaims[at][s.claim] = true
}

func (a DifferenceAmount) isSame(b DifferenceAmount) bool {
	isSameExpected := (a.ExpectedCents == nil) == (b.ExpectedCents == nil) && (a.ExpectedCents == nil || *a.ExpectedCents == *b.ExpectedCents)
	return isSameExpected && a.Region == b.Region && a.SettledCents == b.SettledCents && a.AtLeast == b.AtLeast && slices.Equal(a.Codes, b.Codes)
}

var reasonCode = regexp.MustCompile(`^[A-Z]{0,3}[0-9]{1,4}$`)

// publicCodes keeps X12's own codes and no other words a payer put in their
// place, since the answer goes in a public issue.
func publicCodes(codes []string) []string {
	kept := []string{}
	for _, code := range codes {
		if !reasonCode.MatchString(code) {
			code = codeOther
		}
		if !slices.Contains(kept, code) {
			kept = append(kept, code)
		}
	}
	slices.Sort(kept)
	return kept
}
