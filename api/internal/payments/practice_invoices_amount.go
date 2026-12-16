package payments

import (
	"regexp"
	"strconv"
	"strings"
)

// searchAmount is a search that reads as a dollar amount: "750", "$750",
// "1,000" and "1000.50" all do, and an Invoice for exactly that sum matches.
// Anything else is a reference or a name, so it names no amount.
var searchAmount = regexp.MustCompile(`^\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$`)

// searchAmountCents is the cents a search names, and false when it names no
// sum of money. It does not overflow: the longest search is 100 characters
// and a sum past what an Invoice can hold matches nothing.
func searchAmountCents(search string) (int64, bool) {
	found := searchAmount.FindStringSubmatch(search)
	if found == nil {
		return 0, false
	}
	dollars, err := strconv.ParseInt(strings.ReplaceAll(found[1], ",", ""), 10, 64)
	if err != nil || dollars > 1_000_000_000 {
		return 0, false
	}
	cents := int64(0)
	if found[2] != "" {
		cents, _ = strconv.ParseInt((found[2] + "0")[:2], 10, 64)
	}
	return dollars*100 + cents, true
}
