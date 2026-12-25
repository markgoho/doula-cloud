package main

import (
	"flag"
	"os"
	"reflect"
	"slices"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/feedback"
	"doula-cloud/api/internal/legal"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/tools/tsgen"
)

var updateOpsTypes = flag.Bool("update-ops-types", false, "write ops/src/lib/bff.generated.ts from the route table")

// answersNoBody is every route that sends nothing on success. Any other route
// has to declare what it answers with, which handle takes as its argument.
var answersNoBody = []string{
	"DELETE /api/session",
	"POST /api/session/step-up",
	"POST /api/session/step-up/passkey",
}

func opsRoutes() (routes []tsgen.Route, bodiless []string) {
	for _, route := range mount(Deps{}).declared {
		if route.Responses[0] == reflect.TypeFor[apierr.NoBody]() {
			bodiless = append(bodiless, route.Method+" "+route.Path)
		}
		routes = append(routes, tsgen.Route{Method: route.Method, Path: route.Path, Responses: route.Responses})
	}
	return routes, bodiless
}

func TestRoutes_EveryOneButTheBodilessDeclaresItsBody(t *testing.T) {
	_, bodiless := opsRoutes()
	slices.Sort(bodiless)
	if !slices.Equal(bodiless, answersNoBody) {
		t.Errorf("routes that declare no body = %v, want %v", bodiless, answersNoBody)
	}
}

// logUnion is the operator log's row as one variant per act, each with the
// details type the act writes.
func logUnion() tsgen.Union {
	union := tsgen.Union{Of: reflect.TypeFor[opsapi.LogRow](), Tag: "action", Payload: "details"}
	for _, details := range opsapi.ActVariants() {
		union.Variants = append(union.Variants, tsgen.Variant{Tag: string(details.Action()), Payload: reflect.TypeOf(details)})
	}
	return union
}

// TestResponses_AreCurrent is the drift check (ADR-0081): the module the ops
// app reads its response types from is what the route table gives now.
func TestResponses_AreCurrent(t *testing.T) {
	routes, _ := opsRoutes()
	want, err := tsgen.RenderFor("../..", routes, tsgen.Target{
		Command:    "go test -run TestResponses_AreCurrent -update-ops-types .",
		Where:      "api/cmd/ops/",
		Unprefixed: true,
		Unions:     []tsgen.Union{logUnion()},
		Names: map[reflect.Type]string{
			reflect.TypeFor[stripemode.Mode]():   "StripeMode",
			reflect.TypeFor[legal.DocumentKey](): "LegalDocumentKey",
			reflect.TypeFor[feedback.Kind]():     "FeedbackKind",
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if *updateOpsTypes {
		if err := os.WriteFile(tsgen.OpsOutputPath("../.."), []byte(want), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	got, err := os.ReadFile(tsgen.OpsOutputPath("../.."))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != want {
		t.Fatal("ops/src/lib/bff.generated.ts is out of date with the route table: run `go test -run TestResponses_AreCurrent -update-ops-types .` in api/cmd/ops and commit the result")
	}
}
