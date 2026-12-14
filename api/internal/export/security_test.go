package export_test

import (
	"go/parser"
	"go/token"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

// TestExportPackageNeverImportsTheDecryptionCapability is the structural
// half of the sealed-diff acceptance criterion: it is not enough that
// today's output happens to be ciphertext (TestHandler_
// ErasedClientExportsRedactedWithSealedDiff proves that behaviorally) --
// the package must have no way to decrypt one at all. clientkey.Open is
// the only function anywhere that can turn a sealed diff back into
// plaintext. Parsing every non-test file's import declarations (not
// grepping their text -- a doc comment is allowed to name the package it
// deliberately doesn't import, the way entities.go's own activity.csv
// comment does) and asserting clientkey is never among them is a
// structural proof that it is unreachable from here, stronger than any
// output assertion a future change to this package could still satisfy
// while quietly adding a decrypt path.
func TestExportPackageNeverImportsTheDecryptionCapability(t *testing.T) {
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatalf("read package dir: %v", err)
	}
	checked := 0
	fset := token.NewFileSet()
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".go") || strings.HasSuffix(e.Name(), "_test.go") {
			continue
		}
		checked++
		f, err := parser.ParseFile(fset, filepath.Join(".", e.Name()), nil, parser.ImportsOnly)
		if err != nil {
			t.Fatalf("parse %s: %v", e.Name(), err)
		}
		for _, imp := range f.Imports {
			path := strings.Trim(imp.Path.Value, `"`)
			if strings.Contains(path, "clientkey") {
				t.Fatalf("%s imports %q -- the export path must never be able to reach a Client data key", e.Name(), path)
			}
		}
	}
	if checked == 0 {
		t.Fatal("no non-test .go files found to check -- this test would pass vacuously")
	}
}

// TestHandler_ErasedClientExportsRedactedWithSealedDiff is the erasure
// acceptance criterion: an erased Client appears in her redacted state,
// with the fact and date of erasure, and her sealed Activity diffs
// appear unreadable rather than decrypted.
func TestHandler_ErasedClientExportsRedactedWithSealedDiff(t *testing.T) {
	e := newEnv(t, fixture.WithClient(fixture.ClientName("Ada Lovelace"), fixture.ClientEmail("ada@example.com")))
	clientURL := e.PracticeURL("/clients/" + e.Engagement.Client.ID)

	// A real edit through the endpoint, so its Activity row is genuinely
	// sealed under her key, holding her phone number in the diff.
	reqtest.ExpectStatus(t, http.MethodPut, clientURL, http.StatusOK, e.SignedIn, reqtest.JSON(client.EditRequest{
		GivenName: "Ada", FamilyName: "Lovelace", Email: "ada@example.com", Phone: "585-555-0199", Override: true,
	}))
	reqtest.ExpectStatus(t, http.MethodPost, clientURL+"/erasure", http.StatusOK, e.SignedIn)

	files := e.archive()

	clientCSV := files["client.csv"]
	if !strings.Contains(clientCSV, "Erased Client") {
		t.Fatalf("client.csv does not show the erased placeholder name: %s", clientCSV)
	}
	if strings.Contains(clientCSV, "Ada") || strings.Contains(clientCSV, "Lovelace") || strings.Contains(clientCSV, "585-555") {
		t.Fatalf("client.csv still carries erased personal data: %s", clientCSV)
	}
	if onlyRow(t, "client.csv", parseCSV(t, clientCSV)).get("erased_at") == "" {
		t.Fatalf("client.csv erased_at is blank, want the erasure timestamp")
	}

	activityCSV := files["activity.csv"]
	if strings.Contains(activityCSV, "585-555-0199") {
		t.Fatalf("activity.csv leaked the plaintext phone number from a sealed diff: %s", activityCSV)
	}
	if !strings.Contains(activityCSV, `"enc"`) {
		t.Fatalf("activity.csv has no sealed ({\"v\":...,\"enc\":...}) diff at all -- the edit's own row should still be there, still ciphertext: %s", activityCSV)
	}
}

// TestHandler_ManyClientsAndEngagementsAllLand checks the archive against a
// real dataset, not a two-row fixture.
func TestHandler_ManyClientsAndEngagementsAllLand(t *testing.T) {
	e := newEnv(t)
	const count = 60
	for range count {
		e.AnotherEngagement()
	}

	files := e.archive()
	if rows := parseCSV(t, files["client.csv"]); len(rows) != count+1 {
		t.Fatalf("client.csv rows = %d, want %d (header + %d Clients)", len(rows), count+1, count)
	}
}

// TestHandler_RefusesAnUnknownOrMalformedPractice covers the two shapes
// staffauth.Middleware itself already refuses before this handler ever
// runs: a syntactically invalid id (400) and a well-formed id naming no
// Practice this caller belongs to (403, indistinguishable from a real
// Practice she isn't a member of -- ADR-0008 never leaks which).
func TestHandler_RefusesAnUnknownOrMalformedPractice(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodGet, e.URL("/api/practices/not-a-uuid/export"), http.StatusBadRequest, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodGet, e.URL("/api/practices/00000000-0000-0000-0000-000000000000/export"), http.StatusForbidden, e.SignedIn)
}
