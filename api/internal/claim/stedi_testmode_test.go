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
	refused := func(status int, body []byte) { t.Logf("Stedi answered %d: %s", status, body) }
	stedi := clearinghouse.NewStedi(key, &http.Client{Timeout: time.Minute, Transport: &testClaimsOnly{next: http.DefaultTransport, refused: refused}})
	if !fileEach(testClaims, func(c testClaim) bool {
		return t.Run(c.name, func(t *testing.T) {
			receipt, err := stedi.SubmitClaim(t.Context(), c.built(t))
			if err != nil {
				t.Fatalf("Stedi refused the request: %v", err)
			}
			if !receipt.Accepted || receipt.ClaimID == "" {
				t.Fatalf("Stedi's edits refused the claim: %q", receipt.Problems)
			}
			t.Logf("Stedi accepted claim %s", receipt.ClaimID)
		})
	}) {
		t.Fatal("Stedi refused a claim, so nothing more is sent")
	}
}
