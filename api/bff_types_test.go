package main

import (
	"flag"
	"os"
	"reflect"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/tools/tsgen"
)

var updateBFFTypes = flag.Bool("update-bff-types", false, "write app/src/lib/bff.generated.ts from the route table")

// bffRoutes is every mounted route and the body its handler declares it
// encodes, from both registries a route can land in.
func bffRoutes(gated []staffauth.GatedRoute, writes []idempotency.Route) []tsgen.Route {
	var out []tsgen.Route
	for _, route := range gated {
		out = append(out, tsgen.Route{Method: route.Method, Path: route.Pattern, Responses: route.Responses})
	}
	for _, route := range writes {
		method, path, _ := strings.Cut(route.Pattern, " ")
		out = append(out, tsgen.Route{Method: method, Path: path, Responses: route.Responses})
	}
	return out
}

// TestRoutes_EveryMountedRouteDeclaresItsBody fails for a route mounted with a
// handler that does not say what it answers with (ADR-0081), so the app cannot
// name it. A route with no body is apierr.NoBody; a download is apierr.Blob.
func TestRoutes_EveryMountedRouteDeclaresItsBody(t *testing.T) {
	_, gated, writes := routes(testDeps())
	declared := map[string]bool{}
	var mounted []string
	for _, route := range bffRoutes(gated, writes) {
		mounted = append(mounted, route.Key())
		declared[route.Key()] = declared[route.Key()] || len(route.Responses) > 0
	}
	var undeclared []string
	for _, key := range slices.Compact(slices.Sorted(slices.Values(mounted))) {
		if !declared[key] {
			undeclared = append(undeclared, key)
		}
	}
	if len(undeclared) > 0 {
		t.Errorf("%d mounted routes declare no body (build the handler with apierr.Bind, Respond or HandlerOf; apierr.NoBody or apierr.Blob where there is no JSON):\n%s", len(undeclared), strings.Join(undeclared, "\n"))
	}
}

// bffUnions are the structs the app narrows on a tag rather than reads whole.
// The Contract on the Client detail is one variant per contracts.Status, so a
// new status fails here until the detail says what it carries.
func bffUnions(t *testing.T) []tsgen.Union {
	t.Helper()
	statuses := []contracts.Status{contracts.StatusDraft, contracts.StatusSent, contracts.StatusSigned, contracts.StatusVoided}
	if len(client.ContractCarries) != len(statuses) {
		t.Fatalf("client.ContractCarries has %d states, contracts has %d", len(client.ContractCarries), len(statuses))
	}
	union := tsgen.Union{Of: reflect.TypeFor[client.EngagementContract](), Tag: "state"}
	for _, status := range statuses {
		carries, ok := client.ContractCarries[string(status)]
		if !ok {
			t.Fatalf("client.ContractCarries has no entry for the Contract status %q", status)
		}
		union.Variants = append(union.Variants, tsgen.Variant{Tag: string(status), Fields: carries.Always, Maybe: carries.Maybe})
	}
	detail := tsgen.Union{Of: reflect.TypeFor[client.DetailResponse](), Tag: "standing"}
	for _, standing := range clientstanding.Standings {
		variant := tsgen.Variant{Tag: string(standing)}
		if standing.IsTombstone() {
			variant.Type = reflect.TypeFor[client.MergedDetailResponse]()
		}
		detail.Variants = append(detail.Variants, variant)
	}
	return []tsgen.Union{union, detail}
}

// bffValues says what each named interface type of values holds. An answer is
// one of three, by the question's type; an activity value is the Practice's own.
func bffValues() map[reflect.Type]string {
	return map[reflect.Type]string{
		reflect.TypeFor[plans.Answer]():       "string | string[] | boolean",
		reflect.TypeFor[activitypage.Value](): "unknown",
	}
}

// bffStrings are the Activity actions the app words: every action, and the
// ones a Client's own ledger shows her.
func bffStrings() map[string][]string {
	return map[string][]string{
		"ActivityAction": activity.Actions(),
		"ClientActivityAction": activity.ActionsWhere(func(k activity.Kind) bool {
			return k.Subject == activity.SubjectEngagement && k.Readers.Client()
		}),
	}
}

// TestResponses_AreCurrent is the drift check (ADR-0081): the module the app
// reads its response types from is what the route table gives now. A change to
// a DTO a route declares fails here until the module is written again, and the
// app's own type check then fails where it read the old shape.
func TestResponses_AreCurrent(t *testing.T) {
	_, gated, writes := routes(testDeps())
	target := tsgen.AppTarget(bffUnions(t), bffValues())
	target.Strings = bffStrings()
	want, err := tsgen.RenderFor(".", bffRoutes(gated, writes), target)
	if err != nil {
		t.Fatal(err)
	}
	if *updateBFFTypes {
		if err := os.WriteFile(tsgen.OutputPath("."), []byte(want), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	got, err := os.ReadFile(tsgen.OutputPath("."))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != want {
		t.Fatal("app/src/lib/bff.generated.ts is out of date with the route table: run `go test -run TestResponses_AreCurrent -update-bff-types .` in api/ and commit the result")
	}
}
