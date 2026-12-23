package payerrates

import "encoding/json/v2"

// MatchesSegment and Touches read a fact pattern as the shown rules do.
var (
	MatchesSegment = matchesSegment
	Touches        = touches
)

// ParseShown reads an inventory against the embedded rates file.
func ParseShown(inventory map[string]any) ([]ShownRule, error) {
	data, err := json.Marshal(inventory)
	if err != nil {
		return nil, err //nolint:wrapcheck // a test reads it as it is
	}
	return parseRules(data, Must())
}
