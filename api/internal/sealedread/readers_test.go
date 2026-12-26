package sealedread_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"maps"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// sealedColumns finds a query that names a value sealed_reads answers for: a
// member ID, a held value or a returned claim file.
var sealedColumns = regexp.MustCompile(`\bmember_id\b|\bclient_erasure_holds\b|\bclaim_files\b`)

// openers are the names that hand out a sealed value without a query of their
// own: a shared column list, and the one unseal that records nothing.
var openers = []string{"payerColumns", "claimIdentityQuery", "claimFilesQuery", "KeptAnswers", "waitingFiles", "OpenUnrecorded"}

const (
	records  = "records the read"
	noValue  = "lets no value out"
	written  = "writes or empties the values"
	archived = "read into the archive, which recordSealedReads records"
	shared   = "text the declarations listed here are built from"
)

// readers is every declaration outside the tests that touches a sealed value,
// and what keeps the record of reads whole there. A new one fails the test
// below until it is listed: record the read, or say why there is none.
var readers = map[string]string{
	"claim.failedSendArrived":          noValue,
	"claim.loadWaiting":                "applied to its own Claim as on arrival, and no reader is given it",
	"claim.markWaiting":                noValue,
	"claim.storeFile":                  written,
	"claim.waitingFiles":               shared,
	"claimcharge.draftServices":        noValue,
	"client.ClaimHeld":                 noValue,
	"client.ReadClaimIdentity":         records,
	"client.bornOn":                    "counted into the end of a hold, which tells at most the year",
	"client.claimIdentityQuery":        shared,
	"client.FinishHoldsOfPractice":     written,
	"claimwaiting.KeptAnswers":         shared,
	"client.waiting":                   noValue,
	"client.ToldHandler":               written,
	"client.dataTables":                noValue,
	"client.eraseClaimFiles":           written,
	"client.EraseArrivedClaimFile":     written,
	"client.EraseClaimFilesOfPractice": written,
	"client.filedSpellings":            shared,
	"client.finishHold":                written,
	"client.heldMemberIDs":             "read into readHold, which records",
	"client.holdClaimFields":           written,
	"client.openDiff":                  "only the names of the fields that changed leave",
	"client.payerWordErasures":         written,
	"client.readHold":                  records,
	"client.redactPayerPeriods":        written,
	"clientkey.OpenUnrecorded":         "openDiff is its one caller",
	"engagement.CheckOnDate":           "check records",
	"engagement.PayerOfferHandler":     records,
	"engagement.RecordPayerHandler":    written,
	"engagement.listPayerPeriods":      records,
	"engagement.lockPayerPeriod":       "EndPayerHandler and check record",
	"engagement.openPayerEndingBefore": "read into the sealed Activity entry, and no reader is given it",
	"engagement.payerColumns":          shared,
	"engagement.reload":                "check has recorded the same request's read",
	"export.claimFileIsExported":       shared,
	"export.claimFilesQuery":           shared,
	"export.entities":                  archived,
	"export.sealedInArchiveQuery":      noValue,
	"export.writeClaimFiles":           archived,
}

func TestReaders_EveryPlaceASealedValueIsReadSaysWhoRecordsIt(t *testing.T) {
	found := map[string]bool{}
	fset := token.NewFileSet()
	err := filepath.WalkDir("../..", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") || strings.Contains(path, "/sealedread/") || strings.Contains(path, "/testdb/") || strings.Contains(path, "/fixture/") {
			return err
		}
		file, err := parser.ParseFile(fset, path, nil, parser.SkipObjectResolution)
		if err != nil {
			return err //nolint:wrapcheck // the test fails on it as it is
		}
		for _, decl := range file.Decls {
			for name, node := range declarations(decl) {
				if touchesSealed(node) {
					found[file.Name.Name+"."+name] = true
				}
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range slices.Sorted(maps.Keys(found)) {
		if readers[name] == "" {
			t.Errorf("%s touches a sealed value and readers does not say how that read is recorded", name)
		}
	}
	for _, name := range slices.Sorted(maps.Keys(readers)) {
		if !found[name] {
			t.Errorf("readers lists %s, which touches no sealed value", name)
		}
	}
}

func declarations(decl ast.Decl) map[string]ast.Node {
	out := map[string]ast.Node{}
	switch d := decl.(type) {
	case *ast.FuncDecl:
		out[d.Name.Name] = d
	case *ast.GenDecl:
		if d.Tok == token.IMPORT {
			return out
		}
		for _, spec := range d.Specs {
			if v, ok := spec.(*ast.ValueSpec); ok {
				out[v.Names[0].Name] = v
			}
		}
	}
	return out
}

func touchesSealed(node ast.Node) bool {
	touches := false
	ast.Inspect(node, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.BasicLit:
			touches = touches || n.Kind == token.STRING && sealedColumns.MatchString(n.Value)
		case *ast.Ident:
			touches = touches || slices.Contains(openers, n.Name)
		}
		return !touches
	})
	return touches
}
