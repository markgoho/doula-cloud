package payerrates_test

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"fmt"
	"maps"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/payerrates"
)

// The inventory of claims rules (#3703). "Adding or changing a rule" in
// docs/research/claims-rules-provenance.md says what each failure here asks
// for.
type inventory struct {
	Groups    []ruleGroup       `json:"groups"`
	Rules     []claimsRule      `json:"rules"`
	Choices   []ownChoice       `json:"choices"`
	NotRules  []notARule        `json:"notRules"`
	NotFacts  map[string]string `json:"notFacts"`
	Sources   []ruleSource      `json:"sources"`
	Answers   []writtenAnswer   `json:"answers"`
	Offices   []askedOffice     `json:"offices"`
	Questions []openQuestion    `json:"questions"`
	Watch     []watchException  `json:"watch"`
	Indexes   []watchedIndex    `json:"indexes"`
}

type ruleGroup struct {
	ID      string `json:"id"`
	Table   string `json:"table"`
	Counted string `json:"counted"`
}

type claimsRule struct {
	ID     string   `json:"id"`
	Group  string   `json:"group"`
	Rule   string   `json:"rule"`
	Where  []string `json:"where,omitempty"`
	Facts  []string `json:"facts,omitempty"`
	Pin    string   `json:"pin,omitempty"`
	KeptBy string   `json:"keptBy,omitempty"`
	Code   []string `json:"code,omitempty"`
	Source string   `json:"source,omitempty"`
	Quote  string   `json:"quote,omitempty"`
	Tag    string   `json:"tag"`
	Scope  string   `json:"scope"`
	// Stays is the issue that takes a hardcoded rule out of the code, or why it
	// stays there.
	Stays string `json:"stays,omitempty"`
	Note  string `json:"note,omitempty"`
	// Allowed is why a rule nobody has confirmed may still act on a Claim.
	Allowed *allowance `json:"allowed,omitempty"`
	// Shown is the rule in the words a Practice reads beside an amount.
	Shown *shownWords `json:"shown,omitempty"`
	// Against are the payer's reason codes that say this rule did not hold.
	Against []string `json:"against,omitempty"`
	// AgainstPayers says whose codes those are, for a rule with no facts.
	AgainstPayers string `json:"againstPayers,omitempty"`
}

type shownWords struct {
	As      string `json:"as"`
	Says    string `json:"says"`
	Region  string `json:"region,omitempty"`
	Service string `json:"service,omitempty"`
}

type allowance struct {
	Because string `json:"because"`
	Until   string `json:"until"`
}

type ownChoice struct {
	Choice     string   `json:"choice"`
	Where      []string `json:"where"`
	RecordedIn string   `json:"recordedIn"`
	Facts      []string `json:"facts,omitempty"`
	Pin        string   `json:"pin,omitempty"`
	Code       []string `json:"code,omitempty"`
}

type notARule struct {
	Because string   `json:"because"`
	Code    []string `json:"code"`
}

type ruleSource struct {
	Key    string `json:"key"`
	By     string `json:"by"`
	Title  string `json:"title"`
	URL    string `json:"url"`
	Detail string `json:"detail,omitempty"`
}

type writtenAnswer struct {
	Key        string `json:"key"`
	From       string `json:"from"`
	By         string `json:"by"`
	Answered   string `json:"answered"`
	Question   string `json:"question"`
	Text       string `json:"text"`
	Kept       string `json:"kept"`
	RecordedIn string `json:"recordedIn"`
}

// askedOffice is who a question goes to, and where its address is printed.
type askedOffice struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	At        string `json:"at"`
	PrintedIn string `json:"printedIn"`
	Sent      string `json:"sent,omitempty"`
}

type openQuestion struct {
	Key    string          `json:"key"`
	Office string          `json:"office"`
	Rules  []string        `json:"rules"`
	Ask    string          `json:"ask,omitempty"`
	Closed *closedQuestion `json:"closed,omitempty"`
}

type closedQuestion struct {
	How     string `json:"how"`
	Because string `json:"because"`
}

type watchException struct {
	URL       string `json:"url"`
	How       string `json:"how"`
	Because   string `json:"because"`
	RecheckBy string `json:"recheckBy,omitempty"`
	By        string `json:"by,omitempty"`
	FetchURL  string `json:"fetchUrl,omitempty"`
	Keep      string `json:"keep,omitempty"`
	From      string `json:"from,omitempty"`
	To        string `json:"to,omitempty"`
}

type watchedIndex struct {
	URL   string `json:"url"`
	Title string `json:"title"`
	Links string `json:"links"`
	Read  []struct {
		URL     string `json:"url"`
		Because string `json:"because"`
	} `json:"read"`
}

const (
	tagQuoted   = "quoted"
	tagAnswered = "answered"
	tagInferred = "inferred"
	tagUnread   = "inferred, not read"
)

func readInventory(t *testing.T) inventory {
	t.Helper()
	data, err := os.ReadFile("rules.json")
	if err != nil {
		t.Fatal(err)
	}
	var file inventory
	if err := json.Unmarshal(data, &file, json.RejectUnknownMembers(true)); err != nil {
		t.Fatalf("rules.json: %v", err)
	}
	return file
}

type fact struct{ path, value string }

// factsIn is every fact in a rates file as payer.field.field, with a list's
// items named by their own id, place, code, region, event or kind.
func factsIn(t *testing.T, data []byte) []fact {
	t.Helper()
	var file struct {
		Payers      []map[string]any `json:"payers"`
		Adjustments []any            `json:"adjustments"`
	}
	if err := json.Unmarshal(data, &file); err != nil {
		t.Fatalf("rates.json: %v", err)
	}
	var found []fact
	for _, payer := range file.Payers {
		walkFacts(t, fmt.Sprint(payer["id"]), payer, &found)
	}
	walkFacts(t, "adjustments", file.Adjustments, &found)
	slices.SortFunc(found, func(a, b fact) int { return strings.Compare(a.path+"="+a.value, b.path+"="+b.value) })
	return found
}

func walkFacts(t *testing.T, at string, value any, found *[]fact) {
	t.Helper()
	switch v := value.(type) {
	case map[string]any:
		held := maps.Clone(v)
		delete(held, "source")
		delete(held, "id")
		for key, member := range held {
			walkFacts(t, at+"."+key, member, found)
		}
		if len(held) > 0 {
			return
		}
		value = held
	case []any:
		if len(v) > 0 {
			if _, isObject := v[0].(map[string]any); isObject {
				for index, item := range v {
					object, _ := item.(map[string]any)
					walkFacts(t, at+"."+nameOf(object, index), object, found)
				}
				return
			}
		}
	}
	text, err := json.Marshal(value, json.Deterministic(true))
	if err != nil {
		t.Fatal(err)
	}
	*found = append(*found, fact{at, string(text)})
}

func nameOf(item map[string]any, index int) string {
	kind, _ := item["kind"].(string)
	code, _ := item["code"].(string)
	if kind != "" && code != "" {
		return kind + "." + code
	}
	for _, key := range []string{"id", "visit", "code", "region", "event", "kind"} {
		if name, ok := item[key].(string); ok {
			return name
		}
	}
	return strconv.Itoa(index)
}

// covers is whether a pattern names the fact or something above it. Each
// segment is a glob, or several joined by |.
func covers(pattern, factPath string) bool {
	want, have := strings.Split(pattern, "."), strings.Split(factPath, ".")
	if len(want) > len(have) {
		return false
	}
	for at, segment := range want {
		if !payerrates.MatchesSegment(segment, have[at]) {
			return false
		}
	}
	return true
}

func covered(patterns []string, factPath string) bool {
	return slices.ContainsFunc(patterns, func(pattern string) bool { return covers(pattern, factPath) })
}

func pinOf(patterns []string, facts []fact) string {
	hash := sha256.New()
	for _, f := range facts {
		if covered(patterns, f.path) {
			_, _ = fmt.Fprintf(hash, "%s=%s\n", f.path, f.value)
		}
	}
	return hex.EncodeToString(hash.Sum(nil))[:12]
}

func (i inventory) factPatterns() []string {
	var all []string
	for _, r := range i.Rules {
		all = append(all, r.Facts...)
	}
	for _, c := range i.Choices {
		all = append(all, c.Facts...)
	}
	return all
}

func (i inventory) unlistedFacts(facts []fact) []string {
	patterns := i.factPatterns()
	var unlisted []string
	for _, f := range facts {
		segments := strings.Split(f.path, ".")
		if len(segments) > 1 && segments[0] != "adjustments" && i.NotFacts[segments[1]] != "" {
			continue
		}
		if !covered(patterns, f.path) {
			unlisted = append(unlisted, f.path)
		}
	}
	return unlisted
}

func ratesFacts(t *testing.T) []fact {
	t.Helper()
	data, err := os.ReadFile("rates.json")
	if err != nil {
		t.Fatal(err)
	}
	return factsIn(t, data)
}

func TestEveryFactInTheRatesFileHasARule(t *testing.T) {
	inv, facts := readInventory(t), ratesFacts(t)

	for _, unlisted := range inv.unlistedFacts(facts) {
		t.Errorf("rates.json has %s and no rule in rules.json names it", unlisted)
	}
	for _, pattern := range inv.factPatterns() {
		if strings.Count(pattern, ".") == 0 {
			t.Errorf("rules.json names all of %s; name the fact", pattern)
		}
		if !slices.ContainsFunc(facts, func(f fact) bool { return covers(pattern, f.path) }) {
			t.Errorf("rules.json names %s, which rates.json no longer has", pattern)
		}
	}
}

func TestARuleIsReadAgainWhenItsFactsChange(t *testing.T) {
	facts := ratesFacts(t)
	check := func(name string, patterns []string, pin, keptBy string) {
		if len(patterns) == 0 || keptBy != "" {
			return
		}
		if want := pinOf(patterns, facts); pin != want {
			t.Errorf("%s: what rates.json says under %s is not what its rule was written for. Check the rule, its quote and its tag against the source, then set its pin to %q", name, strings.Join(patterns, ", "), want)
		}
	}
	inv := readInventory(t)
	for _, r := range inv.Rules {
		check(r.ID, r.Facts, r.Pin, r.KeptBy)
	}
	for _, c := range inv.Choices {
		check(c.Choice, c.Facts, c.Pin, "")
	}
}

func (i inventory) listedCode() map[string]bool {
	listed := map[string]bool{}
	for _, r := range i.Rules {
		for _, anchor := range r.Code {
			listed[anchor] = true
		}
	}
	for _, c := range i.Choices {
		for _, anchor := range c.Code {
			listed[anchor] = true
		}
	}
	for _, n := range i.NotRules {
		for _, anchor := range n.Code {
			listed[anchor] = true
		}
	}
	return listed
}

func TestEveryValueAndRefusalInTheClaimsCodeIsListed(t *testing.T) {
	inv := readInventory(t)
	found, listed := claimsAnchors(t, ".."), inv.listedCode()

	for _, anchor := range slices.Sorted(maps.Keys(found)) {
		if !listed[anchor] {
			t.Errorf("the claims code has %s and rules.json does not list it: add it to the rule it applies, or to notRules with the reason it is not one", anchor)
		}
	}
	for _, anchor := range slices.Sorted(maps.Keys(listed)) {
		if !found[anchor] {
			t.Errorf("rules.json lists %s, which the claims code no longer has", anchor)
		}
	}
	for _, n := range inv.NotRules {
		if n.Because == "" {
			t.Errorf("notRules lists %v with no reason", n.Code)
		}
	}
}

func TestAnUnlistedRuleIsFound(t *testing.T) {
	const newFile = "claim/new.go"
	inv := readInventory(t)
	listed := inv.listedCode()
	for name, c := range map[string]struct{ file, source, want string }{
		"a number in a claims package":       {newFile, "package claim\nfunc cap() bool { return minutes() > 45 }", "claim.cap=45"},
		"a code in a claims package":         {newFile, "package claim\nconst modifier = \"U7\"", "claim.modifier=U7"},
		"a unit count":                       {newFile, "package claim\nfunc fill() Line { return Line{Units: 1} }", "claim.fill=1"},
		"a refusal":                          {newFile, "package claim\nconst CodeTwinsUnpaid = \"twins_unpaid\"", "claim.CodeTwinsUnpaid"},
		"a number inside a query":            {newFile, "package claim\nconst q = `SELECT 1 WHERE age(v.at) > interval '45 days'`", "claim.q=sql 45 days"},
		"a new package that reads the rates": {"tricare/tricare.go", "package tricare\nimport \"doula-cloud/api/internal/payerrates\"\nvar _ = payerrates.Must\nconst visits = 6", "tricare.visits=6"},
	} {
		t.Run(name, func(t *testing.T) {
			if found := anchorsIn(t, c.file, []byte(c.source)); !found[c.want] || listed[c.want] {
				t.Errorf("found %v, want %s and not listed", found, c.want)
			}
		})
	}
	if found := anchorsIn(t, "visit/other.go", []byte("package visit\nconst most = 6")); len(found) > 0 {
		t.Errorf("a file with nothing to do with Claims was read: %v", found)
	}

	added := []fact{{"medicaid-ny.services.lactation.codes", `["S9443"]`}, {"medicaid-ny.priorApproval.days", "3"}, {"medicaid-zz.status", `"fee-schedule"`}, {"adjustments.carc.999", `"x"`}}
	if got := inv.unlistedFacts(added); len(got) != len(added) {
		t.Errorf("unlisted facts = %v, want all of %v", got, added)
	}
	patterns := []string{"p.filing"}
	if pinOf(patterns, []fact{{"p.filing.timelyDays", "90"}}) == pinOf(patterns, []fact{{"p.filing.timelyDays", "91"}}) {
		t.Error("a changed value keeps its pin")
	}
}

var citation = regexp.MustCompile(`\[([A-Za-z0-9.-]+)\]`)

func cited(source string) []string {
	var keys []string
	for _, match := range citation.FindAllStringSubmatch(source, -1) {
		keys = append(keys, match[1])
	}
	return keys
}

func TestEveryRuleSaysWhatBacksIt(t *testing.T) {
	inv := readInventory(t)
	sources, answers, groups, seen := map[string]bool{}, map[string]writtenAnswer{}, map[string]bool{}, map[string]bool{}
	for _, s := range inv.Sources {
		if sources[s.Key] || s.Title == "" || !strings.HasPrefix(s.URL, "https://") {
			t.Errorf("source %s needs one entry with a title and an https address", s.Key)
		}
		sources[s.Key] = true
	}
	for _, a := range inv.Answers {
		if a.From == "" || a.By == "" || a.Question == "" || a.Text == "" || a.Kept == "" || a.RecordedIn == "" || !isDate(a.Answered) || sources[a.Key] {
			t.Errorf("answer %s needs who answered, how, the day, the question, the text, how much of it is kept and where it was recorded", a.Key)
		}
		answers[a.Key] = a
	}
	for _, g := range inv.Groups {
		groups[g.ID] = true
	}
	for _, r := range inv.Rules {
		if seen[r.ID] || r.Rule == "" || !groups[r.Group] || (len(r.Where) == 0 && len(r.Facts) == 0) {
			t.Errorf("%s needs one entry with a rule, a known group and where it is applied", r.ID)
		}
		seen[r.ID] = true
		if !slices.Contains([]string{"generic", "data", "hardcoded"}, r.Scope) {
			t.Errorf("%s has the scope %q", r.ID, r.Scope)
		}
		if (r.Scope == "hardcoded") != (r.Stays != "") {
			t.Errorf("%s is %s and says in stays %q: a hardcoded rule, and no other, names the issue that takes it out of the code or why it stays", r.ID, r.Scope, r.Stays)
		}
		var backing []writtenAnswer
		for _, key := range cited(r.Source) {
			answer, isAnswer := answers[key]
			if isAnswer {
				backing = append(backing, answer)
			} else if !sources[key] {
				t.Errorf("%s cites %s, which is not in sources or answers", r.ID, key)
			}
		}
		switch r.Tag {
		case tagQuoted:
			if r.Quote == "" || (r.Source == "" && r.Group != "states-rate" && r.Group != "states-none") {
				t.Errorf("%s is quoted and has no quote or no source", r.ID)
			}
		case tagAnswered:
			if !slices.ContainsFunc(backing, func(a writtenAnswer) bool { return strings.Contains(a.Text, strings.Trim(r.Quote, `"`)) }) || r.Quote == "" {
				t.Errorf("%s is answered and cites no answer whose text holds its quote", r.ID)
			}
		case tagInferred, tagUnread:
		default:
			t.Errorf("%s has the tag %q", r.ID, r.Tag)
		}
	}
}

var questionKey = regexp.MustCompile(`Q-(DOH|EMED)-\d+`)

func TestEveryQuestionSaysWhoIsAskedAndWhatItSettles(t *testing.T) {
	inv := readInventory(t)
	offices, questions, rules := map[string]bool{}, map[string]openQuestion{}, map[string]claimsRule{}
	for _, o := range inv.Offices {
		if offices[o.ID] || o.Name == "" || o.At == "" || o.PrintedIn == "" || (o.Sent != "" && !isDate(o.Sent)) {
			t.Errorf("office %s needs one entry with a name, an address and where that is printed", o.ID)
		}
		offices[o.ID] = true
	}
	for _, r := range inv.Rules {
		rules[r.ID] = r
	}
	for _, q := range inv.Questions {
		if questions[q.Key].Key != "" || !offices[q.Office] || len(q.Rules) == 0 {
			t.Errorf("%s needs one entry with a known office and the rules it settles", q.Key)
		}
		questions[q.Key] = q
		if (q.Closed == nil || q.Closed.How != "dropped") && q.Ask == "" {
			t.Errorf("%s has no words to ask", q.Key)
		}
		if q.Closed != nil && (!slices.Contains([]string{"replied", "answered", "dropped", "deferred"}, q.Closed.How) || q.Closed.Because == "") {
			t.Errorf("%s is closed and needs how, replied, answered, dropped or deferred, and why", q.Key)
		}
		for _, id := range q.Rules {
			rule, isRule := rules[id]
			if !isRule || (q.Closed == nil && !strings.Contains(rule.Note, q.Key)) {
				t.Errorf("%s is open and the note of %s does not name it", q.Key, id)
			}
		}
	}
	for _, r := range inv.Rules {
		texts := []string{r.Note}
		if r.Allowed != nil {
			texts = append(texts, r.Allowed.Because)
		}
		for _, text := range texts {
			for _, key := range questionKey.FindAllString(text, -1) {
				q := questions[key]
				if !slices.Contains(q.Rules, r.ID) {
					t.Errorf("%s names %s, which does not name it back", r.ID, key)
				}
				if q.Closed != nil && (q.Closed.How != "deferred" || !strings.Contains(text, "deferred")) {
					t.Errorf("%s names %s as if it were open, and it is %s", r.ID, key, q.Closed.How)
				}
			}
		}
	}
}

func TestEveryRuleNamesFilesThatExist(t *testing.T) {
	inv := readInventory(t)
	check := func(name string, where []string) {
		for _, file := range where {
			if _, err := os.Stat("../" + file); err != nil {
				t.Errorf("%s is applied in %s, which does not exist", name, file)
			}
		}
	}
	for _, r := range inv.Rules {
		check(r.ID, r.Where)
	}
	for _, c := range inv.Choices {
		if c.RecordedIn == "" {
			t.Errorf("%s does not say where it was decided", c.Choice)
		}
		check(c.Choice, c.Where)
	}
}

func isDate(text string) bool {
	_, err := time.Parse(time.DateOnly, text)
	return err == nil
}

// A rule nobody has confirmed needs an allowance, unless every payer it is
// about is one no Claim can go to. That exemption ends by itself the day such
// a payer gets a clearinghouse id.
func (i inventory) unconfirmed(file payerrates.File, today string) []string {
	var problems []string
	for _, r := range i.Rules {
		inferred := r.Tag == tagInferred || r.Tag == tagUnread
		switch {
		case !inferred && r.Allowed != nil:
			problems = append(problems, r.ID+" is confirmed, so take its allowance out")
		case !inferred, r.Allowed == nil && noClaimGoesTo(file, r.Facts):
		case r.Allowed == nil || r.Allowed.Because == "" || !isDate(r.Allowed.Until):
			problems = append(problems, r.ID+" is inferred and acts on a Claim: confirm it, or say in allowed why it may stand and until when")
		case r.Allowed.Until < today:
			problems = append(problems, r.ID+" was allowed as an inference until "+r.Allowed.Until+": get its answer, or look at the reason again and move the date")
		}
	}
	return problems
}

func noClaimGoesTo(file payerrates.File, patterns []string) bool {
	about := 0
	for _, payer := range file.Payers {
		if slices.ContainsFunc(patterns, func(p string) bool { return covers(strings.Split(p, ".")[0], payer.ID) }) {
			about++
			if payer.Clearinghouse != nil {
				return false
			}
		}
	}
	return about > 0
}

func TestNoInferredRuleActsOnAClaimWithoutAnAllowance(t *testing.T) {
	today := time.Now().UTC().Format(time.DateOnly)
	for _, problem := range readInventory(t).unconfirmed(payerrates.Must(), today) {
		t.Error(problem)
	}

	file := payerrates.File{Payers: []payerrates.Payer{{ID: "billed", Clearinghouse: &payerrates.Clearinghouse{}}, {ID: "not-billed"}}}
	allowed := &allowance{Because: "asked", Until: "2027-01-31"}
	for _, c := range []struct {
		name string
		rule claimsRule
		ok   bool
	}{
		{"inferred, for a payer a Claim goes to", claimsRule{Tag: tagInferred, Facts: []string{"billed.filing"}}, false},
		{"inferred, in the code", claimsRule{Tag: tagInferred}, false},
		{"inferred, for a payer no Claim goes to", claimsRule{Tag: tagUnread, Facts: []string{"not-billed.filing"}}, true},
		{"inferred and allowed", claimsRule{Tag: tagInferred, Facts: []string{"billed.filing"}, Allowed: allowed}, true},
		{"inferred and allowed until a day that has passed", claimsRule{Tag: tagInferred, Allowed: &allowance{Because: "asked", Until: "2027-01-01"}}, false},
		{"inferred and allowed for no reason", claimsRule{Tag: tagInferred, Allowed: &allowance{Until: "2027-01-31"}}, false},
		{"quoted and still allowed", claimsRule{Tag: tagQuoted, Allowed: allowed}, false},
		{"quoted", claimsRule{Tag: tagQuoted}, true},
	} {
		if got := (inventory{Rules: []claimsRule{c.rule}}).unconfirmed(file, "2027-01-15"); (len(got) == 0) != c.ok {
			t.Errorf("%s: problems = %v", c.name, got)
		}
	}
}

func TestTheNewYorkRegionRuleRestsOnTheStatesAnswer(t *testing.T) {
	inv := readInventory(t)
	at := slices.IndexFunc(inv.Rules, func(r claimsRule) bool { return slices.Contains(r.Facts, "medicaid-ny.regionRule.default") })
	if at < 0 || inv.Rules[at].Tag != tagAnswered || !slices.Contains(cited(inv.Rules[at].Source), "DOH-2026-12-17") {
		t.Fatal("no answered rule for the New York regions cites DOH-2026-12-17")
	}
}

func TestASourceReadByHandIsReadAgainByItsDate(t *testing.T) {
	today := time.Now().UTC().Format(time.DateOnly)
	for _, w := range readInventory(t).Watch {
		switch w.How {
		case "manual":
			if w.Because == "" || !isDate(w.RecheckBy) {
				t.Errorf("%s is read by hand and needs a reason and a recheckBy", w.URL)
			} else if w.RecheckBy < today {
				t.Errorf("%s cannot be fetched and was to be read again by %s: read it in a browser, check the rules that rest on it, then move the date", w.URL, w.RecheckBy)
			}
		case "workflow":
			if w.By == "" || w.Because == "" {
				t.Errorf("%s needs the workflow that watches it and the reason", w.URL)
			}
		case "fetch":
			if w.Because == "" || w.FetchURL+w.Keep+w.From+w.To == "" {
				t.Errorf("%s is fetched as it is and needs no entry", w.URL)
			}
		default:
			t.Errorf("%s is watched by %q", w.URL, w.How)
		}
	}
}
