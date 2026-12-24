package contracts

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/money"
	"doula-cloud/api/internal/staffauth"
)

// priceMergeKey is the reserved merge-field key #967 gives a Contract's
// amount -- resolved by the product the same way clientNameMergeKey and
// PracticeNameMergeKey are, but never stored: see withResolvedPrice.
// Matches the default seeded Contract Template (staffauth/signup.go) and
// app/src/lib/contractTemplate.ts's MERGE_FIELDS entry, so a Practice
// that keeps the default prose gets it resolved with no template edit.
const priceMergeKey = "price"

// withResolvedPrice returns values with priceMergeKey resolved from
// amountCents, when mergeFields (parsed from the Contract's prose) asks
// for it -- the read/render-time counterpart of resolveMergeFieldValues,
// which resolves client_name and practice_name once, at creation, into
// the persisted merge_field_values blob. price is never persisted there:
// ADR-0008's amendment ("Money stops being a merge field") makes the
// real amount_cents column the only place the price lives, so every
// caller that builds a response or renders prose (fillProse) calls this
// once, right after fetchContract, rather than trusting a stored copy
// that PutContractHandler could otherwise be asked to overwrite. Returns
// values unchanged (including a nil map) when the prose never asked for
// a price at all.
func withResolvedPrice(mergeFields []string, values MergeFieldValues, amountCents int64) MergeFieldValues {
	if !slices.Contains(mergeFields, priceMergeKey) {
		return values
	}
	out := make(MergeFieldValues, len(values)+1)
	maps.Copy(out, values)
	out[priceMergeKey] = money.Dollars(amountCents)
	return out
}

// withoutPriceLines is prose with every line that names the price merge
// field left out (#2003): a Contract shown to a reader who may not read
// the Practice's price must not render "Price:" with nothing after it,
// which reads as a defect in the document rather than as something kept
// from her. The whole line goes, not only the placeholder, because the
// line exists to state the price. A blank line that the removal would
// leave doubled is dropped with it, so the paragraphs around it keep
// their one blank line between them.
func withoutPriceLines(prose string) string {
	lines := strings.Split(prose, "\n")
	kept := make([]string, 0, len(lines))
	removedLast := false
	for _, line := range lines {
		if namesPrice(line) {
			removedLast = true
			continue
		}
		if removedLast && strings.TrimSpace(line) == "" && (len(kept) == 0 || strings.TrimSpace(kept[len(kept)-1]) == "") {
			continue
		}
		removedLast = false
		kept = append(kept, line)
	}
	return strings.Join(kept, "\n")
}

// namesPrice reports whether line carries the price merge field.
func namesPrice(line string) bool {
	for _, match := range mergeFieldPattern.FindAllStringSubmatch(line, -1) {
		if match[1] == priceMergeKey {
			return true
		}
	}
	return false
}

// shapeForReader is the last step every Staff-side Contract response
// takes (writeContract calls it), so no route can hand an ambient
// contractor the Practice's price by forgetting to: ADR-0008's money row
// as amended on #282 gives her "her own agreed fee only -- never the
// Practice's price". For her, the price line leaves the prose, "price"
// leaves the merge fields, its value leaves Values, and amountChangedAt
// (the fact that the price moved) is withheld, and so are the amount and
// the hourly rates; the hours stay (#4282). The Client portal's own
// Contract read never comes through here: the Client reads what she
// agreed to pay.
func shapeForReader(reader staffauth.Reader, out ContractResponse) ContractResponse {
	if !reader.IsAmbientContractor() {
		return out
	}
	out.Prose = withoutPriceLines(out.Prose)
	out.MergeFields = slices.DeleteFunc(slices.Clone(out.MergeFields), func(key string) bool { return key == priceMergeKey })
	if _, present := out.Values[priceMergeKey]; present {
		values := maps.Clone(out.Values)
		delete(values, priceMergeKey)
		out.Values = values
	}
	out.AmountChangedAt = nil
	out.AmountCents = nil
	out.AddedHours = withoutMoney(out.AddedHours)
	if out.PostpartumHours != nil {
		hours := *out.PostpartumHours
		held := carehours.Hours{Minutes: &hours.Minutes, OvernightMinutes: hours.OvernightMinutes, HourlyCents: hours.HourlyCents, OvernightHourlyCents: hours.OvernightHourlyCents}
		out.Terms = held.Terms(false)
		hours.HourlyCents, hours.OvernightHourlyCents = nil, nil
		out.PostpartumHours = &hours
	}
	return out
}

// noRateSetMsg is PostContractHandler's refusal when the Practice has no
// rate set for the Engagement's kind (#967's AC). #1885: it is a sentence
// a person reads, in the words the Rates settings page uses ("Birth
// rate", "Postpartum rate", a page titled "Rates"). The Engagement page
// withholds "Create Draft Contract" before the click in this state, so
// this text shows only when that check and the server disagree.
func noRateSetMsg(kind string) string {
	return fmt.Sprintf("Your Practice has no %s rate yet. Set one on the Rates page in Settings before you create a Contract.", kind)
}
