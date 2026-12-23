//go:build stedismoke

package claim_test

import (
	"net/http"
	"os"
	"testing"
)

// Run by stedi-test-claims.yml (#3703).
func TestStediTakesTheClaimsTheCodeBuilds(t *testing.T) {
	key := os.Getenv("STEDI_API_KEY")
	if key == "" || os.Getenv("STEDI_MODE") != "test" {
		t.Fatal("STEDI_API_KEY holds the test key and STEDI_MODE is test, or nothing runs")
	}
	filings := weeklyFilings()
	if os.Getenv("STEDI_ALL_PAYERS") == "true" {
		filings = otherPayerFilings()
	}
	if !fileTestClaims(t, key, http.DefaultTransport, filings) {
		t.Fatal("a claim was not taken, so nothing more is sent")
	}
}
