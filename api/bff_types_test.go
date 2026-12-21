package main

import (
	"flag"
	"os"
	"reflect"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/tools/tsgen"
)

var updateBFFTypes = flag.Bool("update-bff-types", false, "write app/src/lib/bff.generated.ts from the route table")

// bffRoutes is every route that declares the body its handler encodes, from
// both registries a route can land in.
func bffRoutes(gated []staffauth.GatedRoute, writes []idempotency.Route) []tsgen.Route {
	var out []tsgen.Route
	for _, route := range gated {
		if len(route.Responses) > 0 {
			out = append(out, tsgen.Route{Method: route.Method, Path: route.Pattern, Responses: route.Responses})
		}
	}
	for _, route := range writes {
		if len(route.Responses) > 0 {
			method, path, _ := strings.Cut(route.Pattern, " ")
			out = append(out, tsgen.Route{Method: method, Path: path, Responses: route.Responses})
		}
	}
	return out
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

// TestResponses_AreCurrent is the drift check (ADR-0081): the module the app
// reads its response types from is what the route table gives now. A change to
// a DTO a route declares fails here until the module is written again, and the
// app's own type check then fails where it read the old shape.
func TestResponses_AreCurrent(t *testing.T) {
	_, gated, writes := routes(testDeps())
	want, err := tsgen.Render(".", bffRoutes(gated, writes), bffUnions(t)...)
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
