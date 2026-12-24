package activity_test

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"testing"

	"doula-cloud/api/internal/activity"
)

var subjectOfActionType = map[string]string{
	"EngagementAction":          activity.SubjectEngagement,
	"ClientAction":              activity.SubjectClient,
	"PracticeAction":            activity.SubjectPractice,
	"MembershipAction":          activity.SubjectMembership,
	"ConsultationRequestAction": activity.SubjectConsultationRequest,
	"PlanTemplateAction":        activity.SubjectPlanTemplate,
	"ClientFieldTemplateAction": activity.SubjectClientFieldTemplate,
}

var (
	typedAction  = regexp.MustCompile(`(?m)^\s*Action[A-Za-z0-9]+\s+(EngagementAction|ClientAction|PracticeAction|MembershipAction|ConsultationRequestAction|PlanTemplateAction|ClientFieldTemplateAction)\s*=\s*"([a-z_]+)"`)
	clientEvent  = regexp.MustCompile(`(?m)^\s*event[A-Za-z]+\s+eventType\s*=\s*"([a-z_]+)"`)
	sqlInsert    = regexp.MustCompile(`(?s)INSERT INTO activity \(([^)]*)\)\s*(?:VALUES \(([^;]*?)\);|SELECT (.*?)\s+FROM)`)
	sqlString    = regexp.MustCompile(`'([a-z_]+)'`)
	actionColumn = regexp.MustCompile(`\baction\b`)
)

// Every action written anywhere is decided in catalog.go (#3623): each
// typed constant in actions.go, each Client record event, and each action
// a migration's SQL writes. Record refuses the rest, so a Go write path
// without a Kind fails its own test too.
func TestCatalog_DecidesEveryActionWritten(t *testing.T) {
	src, err := os.ReadFile("actions.go")
	if err != nil {
		t.Fatal(err)
	}
	found := typedAction.FindAllStringSubmatch(string(src), -1)
	if len(found) < 120 {
		t.Fatalf("scan found %d typed actions, want the whole vocabulary", len(found))
	}
	for _, m := range found {
		requireDecided(t, subjectOfActionType[m[1]], m[2])
	}

	events, err := os.ReadFile("../client/events.go")
	if err != nil {
		t.Fatal(err)
	}
	clientEvents := clientEvent.FindAllStringSubmatch(string(events), -1)
	if len(clientEvents) < 8 {
		t.Fatalf("scan found %d Client events, want them all", len(clientEvents))
	}
	for _, m := range clientEvents {
		requireDecided(t, activity.SubjectClient, m[1])
	}

	migrations, err := filepath.Glob("../../db/migrations/*.sql")
	if err != nil || len(migrations) == 0 {
		t.Fatalf("migrations: %v", err)
	}
	written := 0
	for _, path := range migrations {
		body, err := os.ReadFile(path) //nolint:gosec // a path the test globbed from the repo's own migrations
		if err != nil {
			t.Fatal(err)
		}
		for _, insert := range sqlInsert.FindAllStringSubmatch(string(body), -1) {
			columns := splitColumns(insert[1])
			at := slices.IndexFunc(columns, actionColumn.MatchString)
			values := splitColumns(insert[2] + insert[3])
			if at < 0 || at >= len(values) {
				continue
			}
			literal := sqlString.FindStringSubmatch(values[at])
			if literal == nil {
				continue
			}
			subject := sqlString.FindStringSubmatch(values[slices.Index(columns, "subject_kind")])
			requireDecided(t, subject[1], literal[1])
			written++
		}
	}
	if written < 2 {
		t.Errorf("found %d actions written in SQL, want contract_voided_by_erasure and consultation_request_received at least", written)
	}
}

func splitColumns(list string) []string {
	var out []string
	for _, part := range regexp.MustCompile(`,\s*`).Split(list, -1) {
		out = append(out, regexp.MustCompile(`\s+`).ReplaceAllString(part, " "))
	}
	return out
}

func requireDecided(t *testing.T, subject, action string) {
	t.Helper()
	if _, ok := activity.KindOf(subject, action); !ok {
		t.Errorf("%q on a %s has no Kind in catalog.go: decide its group, what it opens and its detail", action, subject)
	}
}

// Every Kind is decided whole: a subject, a group a screen offers, what it
// opens, and a settings page for a settings target.
func TestCatalog_EveryKindIsDecidedWhole(t *testing.T) {
	targets := []activity.Target{
		activity.TargetNothing, activity.TargetEngagement, activity.TargetContract, activity.TargetInvoice,
		activity.TargetVisit, activity.TargetOffers, activity.TargetDoulaFees, activity.TargetSuperbill,
		activity.TargetClaim, activity.TargetCarePlan, activity.TargetBirthPlan, activity.TargetClient,
		activity.TargetConsultationRequest, activity.TargetStaff, activity.TargetSettings,
	}
	subjects := []string{
		activity.SubjectEngagement, activity.SubjectClient, activity.SubjectPractice,
		activity.SubjectMembership, activity.SubjectConsultationRequest,
		activity.SubjectPlanTemplate, activity.SubjectClientFieldTemplate,
	}
	for _, action := range activity.Actions() {
		var k activity.Kind
		for _, s := range subjects {
			if got, ok := activity.KindOf(s, action); ok {
				k = got
			}
		}
		if k.Readers == activity.Readers(0) {
			t.Errorf("%s: no readers stated", action)
		}
		if !slices.Contains(subjects, k.Subject) {
			t.Errorf("%s: subject %q", action, k.Subject)
		}
		if !slices.Contains(activity.Groups, k.Group) {
			t.Errorf("%s: group %q", action, k.Group)
		}
		if !slices.Contains(targets, k.Opens) {
			t.Errorf("%s: opens %q, want a decided Target", action, k.Opens)
		}
		if (k.Opens == activity.TargetSettings) != (k.Section != "") {
			t.Errorf("%s: opens %q with section %q", action, k.Opens, k.Section)
		}
		if k.Detail == activity.DetailNone && (len(k.Values) > 0 || len(k.Doulas) > 0) {
			t.Errorf("%s: values with no detail kind", action)
		}
	}
}

func TestKind_ClientPageIsTheClientsOwnCareAndNoSmallChange(t *testing.T) {
	for action, want := range map[string]bool{
		string(activity.ActionInvoicePaid):         true,
		"note_added":                               true,
		string(activity.ActionBirthPlanEdited):     false,
		string(activity.ActionPracticeNameChanged): false,
	} {
		var got bool
		for _, s := range []string{activity.SubjectEngagement, activity.SubjectClient, activity.SubjectPractice} {
			if k, ok := activity.KindOf(s, action); ok {
				got = k.ClientPage()
			}
		}
		if got != want {
			t.Errorf("%s ClientPage = %v, want %v", action, got, want)
		}
	}
}

func TestKindOf_RefusesAnActionOnAnotherSubject(t *testing.T) {
	if _, ok := activity.KindOf(activity.SubjectClient, string(activity.ActionInvoicePaid)); ok {
		t.Error("an Engagement action was decided on a Client")
	}
	if _, ok := activity.KindOf(activity.SubjectPlanTemplate, string(activity.ActionPracticeQuestionsChanged)); ok {
		t.Error("a template was decided an action it never records")
	}
}

func TestActionsWhere_IsEveryActionItKeeps(t *testing.T) {
	small := activity.ActionsWhere(func(k activity.Kind) bool { return k.Small })
	if !slices.Contains(small, string(activity.ActionVisitNotesEdited)) || slices.Contains(small, string(activity.ActionVisitLogged)) {
		t.Errorf("small actions = %v, want a Visit's notes edit and not its logging", small)
	}
}

// Writing an action the catalog has not decided is refused before anything
// is written.
func TestRecord_RefusesAnUndecidedAction(t *testing.T) {
	err := activity.Record(t.Context(), nil, activity.Entry{SubjectKind: activity.SubjectEngagement, Action: "something_new"})
	if err == nil {
		t.Fatal("an undecided action was written")
	}
}
