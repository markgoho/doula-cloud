package payments_test

import (
	"fmt"
	"reflect"
	"strings"
	"testing"

	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/payments"
)

// claimWords are the names of what a Practice's insurance billing holds
// (#3474, spec #3461): none of it belongs at Stripe, whose clients carry a
// Client's payment and nothing about who else pays for her care.
var claimWords = []string{"claim", "payer", "remittance", "eligibility", "memberid", "subscriber", "patientcontrol", "diagnos", "procedurecode", "npi"}

func namesClaimData(name string) bool {
	lower := strings.ToLower(name)
	for _, word := range claimWords {
		if strings.Contains(lower, word) {
			return true
		}
	}
	return false
}

// claimFieldsReachableFrom reports every method, parameter type and struct
// field under a type whose name is a Payer, claim or remittance word.
func claimFieldsReachableFrom(t reflect.Type, path string, seen map[reflect.Type]bool) []string {
	var found []string
	if seen[t] {
		return nil
	}
	seen[t] = true
	//nolint:exhaustive // only the kinds that can hold a named field or method matter; the rest hold none
	switch t.Kind() {
	case reflect.Interface:
		for m := range t.Methods() {
			if namesClaimData(m.Name) {
				found = append(found, path+"."+m.Name+": a method")
			}
			for in := range m.Type.Ins() {
				found = append(found, claimFieldsReachableFrom(in, path+"."+m.Name, seen)...)
			}
			for out := range m.Type.Outs() {
				found = append(found, claimFieldsReachableFrom(out, path+"."+m.Name, seen)...)
			}
		}
	case reflect.Struct:
		if namesClaimData(t.Name()) {
			found = append(found, fmt.Sprintf("%s: type %s", path, t.Name()))
		}
		for f := range t.Fields() {
			if namesClaimData(f.Name) {
				found = append(found, fmt.Sprintf("%s.%s: a field", path, f.Name))
			}
			found = append(found, claimFieldsReachableFrom(f.Type, path+"."+f.Name, seen)...)
		}
	case reflect.Pointer, reflect.Slice, reflect.Array:
		found = append(found, claimFieldsReachableFrom(t.Elem(), path, seen)...)
	case reflect.Map:
		found = append(found, claimFieldsReachableFrom(t.Key(), path, seen)...)
		found = append(found, claimFieldsReachableFrom(t.Elem(), path, seen)...)
	default:
	}
	return found
}

// TestNoPayerClaimOrRemittanceFieldReachesStripe holds every Stripe port to
// the bar #3428 set for a Client: no method, parameter, result or field
// anywhere under it names a Payer, claim, remittance or eligibility fact.
func TestNoPayerClaimOrRemittanceFieldReachesStripe(t *testing.T) {
	for name, port := range map[string]reflect.Type{
		"payments.Client":      reflect.TypeFor[payments.Client](),
		"billing.StripeClient": reflect.TypeFor[billing.StripeClient](),
		"payments.FakeCall":    reflect.TypeFor[payments.FakeCall](),
	} {
		if found := claimFieldsReachableFrom(port, name, map[reflect.Type]bool{}); len(found) > 0 {
			t.Errorf("Payer, claim or remittance data reaches Stripe:\n%s", strings.Join(found, "\n"))
		}
	}
}

// TestNoPayerClaimOrRemittanceFieldReachesStripe_CatchesWhatItIsFor proves
// the walk bites: the clearinghouse's own port is full of what it looks for.
func TestNoPayerClaimOrRemittanceFieldReachesStripe_CatchesWhatItIsFor(t *testing.T) {
	found := claimFieldsReachableFrom(reflect.TypeFor[clearinghouse.Client](), "clearinghouse.Client", map[reflect.Type]bool{})
	for _, want := range []string{"SubmitClaim: a method", "RetrieveRemittance: a method", "MemberID: a field"} {
		if !containsLine(found, want) {
			t.Errorf("%q was not reported in %v", want, found)
		}
	}
}

func containsLine(lines []string, want string) bool {
	for _, line := range lines {
		if strings.Contains(line, want) {
			return true
		}
	}
	return false
}
