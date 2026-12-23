//go:build stedismoke

package claim_test

import (
	"net/http"
	"os"
	"testing"
	"time"

	"doula-cloud/api/internal/clearinghouse"
)

// Run by stedi-test-claims.yml (#3703).
func TestStediTakesTheClaimsTheCodeBuilds(t *testing.T) {
	key := os.Getenv("STEDI_API_KEY")
	if key == "" || os.Getenv("STEDI_MODE") != "test" {
		t.Fatal("STEDI_API_KEY holds the test key and STEDI_MODE is test, or nothing runs")
	}
	stedi := clearinghouse.NewStedi(key, &http.Client{Timeout: time.Minute, Transport: testClaimsOnly{http.DefaultTransport}})
	isRefused := false
	for _, c := range testClaims {
		if isRefused {
			t.Fatal("Stedi refused a request, so nothing more is sent with this key")
		}
		t.Run(c.name, func(t *testing.T) {
			receipt, err := stedi.SubmitClaim(t.Context(), c.built(t))

			if isRefused = err != nil; isRefused {
				t.Fatalf("Stedi refused the request: %v", err)
			}
			if !receipt.Accepted || receipt.ClaimID == "" {
				t.Fatalf("Stedi's edits refused the claim: %q", receipt.Problems)
			}
		})
	}
}
