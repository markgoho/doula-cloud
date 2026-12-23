package payerrates

import (
	_ "embed"
	"encoding/json/v2"
	"fmt"
	"path"
	"regexp"
	"slices"
	"strings"
	"sync"
)

//go:embed rules.json
var rulesFile []byte

// Backing is what stands behind a claims rule.
type Backing string

// The three things that can stand behind a rule: words the source prints, the
// payer's own written answer, or DoulaCloud's reading where neither says it.
const (
	BackingStated   Backing = "stated"
	BackingAnswered Backing = "answered"
	BackingReading  Backing = "reading"
)

// RuleSource is a page a rule was read from, and the last day a person read it.
type RuleSource struct {
	Title     string `json:"title"`
	URL       string `json:"url"`
	CheckedOn string `json:"checkedOn"`
}

// RuleAnswer is a payer's written answer.
type RuleAnswer struct {
	From       string `json:"from"`
	Text       string `json:"text"`
	AnsweredOn string `json:"answeredOn"`
}

// ShownRule is a rule from rules.json as a Practice reads it (#3703): what it
// decides, what it says, and what stands behind it.
type ShownRule struct {
	ID      string       `json:"id"`
	Label   string       `json:"label"`
	Says    string       `json:"says"`
	Backing Backing      `json:"backing"`
	Sources []RuleSource `json:"sources"`
	Answers []RuleAnswer `json:"answers"`
	// Rule is the inventory's own words for it, which no Practice reads.
	Rule string `json:"-"`

	facts, against  []string
	againstPayers   string
	region, service string
	isShown         bool
}

type rulesInventory struct {
	Rules []struct {
		ID      string   `json:"id"`
		Rule    string   `json:"rule"`
		Facts   []string `json:"facts"`
		Against []string `json:"against"`
		Payers  string   `json:"againstPayers"`
		Source  string   `json:"source"`
		Tag     string   `json:"tag"`
		Shown   *struct {
			As      string `json:"as"`
			Says    string `json:"says"`
			Region  string `json:"region"`
			Service string `json:"service"`
		} `json:"shown"`
	} `json:"rules"`
	Sources []struct {
		Key   string `json:"key"`
		By    string `json:"by"`
		Title string `json:"title"`
		URL   string `json:"url"`
	} `json:"sources"`
	Answers []struct {
		Key      string `json:"key"`
		From     string `json:"from"`
		Text     string `json:"text"`
		Answered string `json:"answered"`
	} `json:"answers"`
}

var citation = regexp.MustCompile(`\[([A-Za-z0-9.-]+)\]`)

var allRules = sync.OnceValue(func() []ShownRule {
	rules, err := parseRules(rulesFile, Must())
	if err != nil {
		// coverage:ignore reason: the embedded file is parsed by TestAShownRuleSaysWhatBacksIt, so this cannot ship
		panic(err)
	}
	return rules
})

func parseRules(data []byte, file File) ([]ShownRule, error) {
	var inventory rulesInventory
	if err := json.Unmarshal(data, &inventory); err != nil {
		return nil, fmt.Errorf("claims rules: %w", err)
	}
	var rules []ShownRule
	for _, r := range inventory.Rules {
		rule := ShownRule{ID: r.ID, Rule: r.Rule, Backing: backingOf(r.Tag), facts: r.Facts, against: r.Against, againstPayers: r.Payers}
		if r.Shown != nil {
			rule.isShown, rule.Label, rule.Says = true, r.Shown.As, r.Shown.Says
			rule.region, rule.service = r.Shown.Region, r.Shown.Service
		}
		for _, cited := range citation.FindAllStringSubmatch(r.Source, -1) {
			for _, s := range inventory.Sources {
				if s.Key == cited[1] {
					rule.Sources = append(rule.Sources, RuleSource{Title: s.By + ", " + s.Title, URL: s.URL, CheckedOn: file.checkedOn(s.URL, r.Facts)})
				}
			}
			for _, a := range inventory.Answers {
				if a.Key == cited[1] {
					rule.Answers = append(rule.Answers, RuleAnswer{From: a.From, Text: a.Text, AnsweredOn: a.Answered})
				}
			}
		}
		rules = append(rules, rule)
	}
	return rules, nil
}

func backingOf(tag string) Backing {
	switch tag {
	case "quoted":
		return BackingStated
	case "answered":
		return BackingAnswered
	}
	return BackingReading
}

// checkedOn is the last day a person read a page. The ZIP crosswalk is cited
// by the page a person can open and read through its API, so a page the rates
// file does not hold takes the day of the region rule its rule is about.
func (f File) checkedOn(url string, facts []string) string {
	var last string
	for _, payer := range f.Payers {
		sources := slices.Concat(payer.Sources, payer.ClaimSources)
		for _, source := range sources {
			if source.URL == url {
				last = max(last, source.Checked)
			}
		}
	}
	if last != "" {
		return last
	}
	for _, payer := range f.Payers {
		if payer.RegionRule == nil || !touches(facts, payer.ID+".regionRule") {
			continue
		}
		for _, source := range payer.ClaimSources {
			if source.URL == payer.RegionRule.Source {
				last = source.Checked
			}
		}
	}
	return last
}

// matchesSegment is whether one segment of a fact pattern, a glob or several
// joined by |, names have.
func matchesSegment(segment, have string) bool {
	return slices.ContainsFunc(strings.Split(segment, "|"), func(glob string) bool {
		matched, err := path.Match(glob, have)
		return err == nil && matched
	})
}

// touches is whether any pattern names the fact, something above it or
// something under it.
func touches(patterns []string, fact string) bool {
	have := strings.Split(fact, ".")
	return slices.ContainsFunc(patterns, func(pattern string) bool {
		for at, segment := range strings.Split(pattern, ".") {
			if at < len(have) && !matchesSegment(segment, have[at]) {
				return false
			}
		}
		return true
	})
}

// RulesFor is every rule that sets what a payer is expected to pay for a
// service in a region, or that can refuse it, in the inventory's order.
func RulesFor(payerID, serviceID, region string) []ShownRule {
	acts := []string{
		payerID + ".services." + serviceID + ".rates", payerID + ".services." + serviceID + ".limits",
		payerID + ".regionRule", payerID + ".placesOfService", payerID + ".filing",
	}
	return rulesWhere(func(r ShownRule) bool {
		return r.isShown && (r.region == "" || r.region == region) && (r.service == "" || r.service == serviceID) &&
			(len(r.facts) == 0 || slices.ContainsFunc(acts, func(fact string) bool { return touches(r.facts, fact) }))
	})
}

// ChargeRules is every rule about a Practice's own charge, whoever pays.
func ChargeRules() []ShownRule {
	return rulesWhere(func(r ShownRule) bool { return r.isShown && len(r.facts) == 0 })
}

func rulesWhere(isWanted func(ShownRule) bool) []ShownRule {
	found := []ShownRule{}
	for _, rule := range allRules() {
		if isWanted(rule) {
			found = append(found, rule)
		}
	}
	return found
}

// RateRules are the rules that set a payer's rate for a service.
func RateRules(payerID, serviceID, region string) []ShownRule {
	return about(payerID+".services."+serviceID+".rates", RulesFor(payerID, serviceID, region))
}

// RegionRules are the rules that choose which of a payer's rates applies.
func RegionRules(payerID, serviceID, region string) []ShownRule {
	return about(payerID+".regionRule", RulesFor(payerID, serviceID, region))
}

func about(fact string, rules []ShownRule) []ShownRule {
	return slices.DeleteFunc(rules, func(r ShownRule) bool { return !touches(r.facts, fact) })
}

// RulesAgainst is every rule one of the payer's reason codes says did not hold
// for a service.
func RulesAgainst(payerID, serviceID string, codes []string) []ShownRule {
	return rulesWhere(func(r ShownRule) bool {
		return slices.ContainsFunc(r.against, func(code string) bool { return slices.Contains(codes, code) }) &&
			r.isAbout(payerID, serviceID)
	})
}

// isAbout is whether a rule bears on a payer's service. A rule with facts about
// services bears on those services alone, whatever else of the payer's it names.
func (r ShownRule) isAbout(payerID, serviceID string) bool {
	if r.againstPayers != "" {
		return matchesSegment(r.againstPayers, payerID)
	}
	about := payerID
	if slices.ContainsFunc(r.facts, func(fact string) bool { return strings.Contains(fact, ".services.") }) {
		about = payerID + ".services." + serviceID
	}
	return slices.ContainsFunc(r.facts, func(fact string) bool {
		return strings.Contains(fact, ".services.") == (about != payerID) && touches([]string{fact}, about)
	})
}

// PaysElsewhere is whether an amount is what the payer pays for a service in
// another region than this one.
func (p Payer) PaysElsewhere(serviceID, region string, cents int64) bool {
	service, _ := p.Service(serviceID)
	return slices.ContainsFunc(service.Rates, func(r Rate) bool { return r.Region != region && int64(r.Cents) == cents })
}
