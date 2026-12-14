// Package npi checks a National Provider Identifier against the CMS check
// digit standard, "Requirements for National Provider Identifier (NPI) and
// NPI Check Digit" (CMS, 2004; 69 FR 3434): nine digits then one Luhn
// check digit, calculated as if the card issuer prefix 80840 were present,
// which adds the constant 24 to the digit sum.
package npi

const length = 10

// prefixSum is what the 80840 prefix contributes to the Luhn sum.
const prefixSum = 24

func isDigit(c byte) bool { return c >= '0' && c <= '9' }

// CheckDigit returns the check digit for a nine-digit identifier and
// whether the input was nine ASCII digits.
func CheckDigit(nine string) (int, bool) {
	if len(nine) != length-1 {
		return 0, false
	}
	sum := prefixSum
	for i := range len(nine) {
		if !isDigit(nine[i]) {
			return 0, false
		}
		d := int(nine[i] - '0')
		if i%2 == 0 {
			d *= 2
			if d > 9 {
				d -= 9
			}
		}
		sum += d
	}
	return (10 - sum%10) % 10, true
}

// Valid reports whether s is exactly ten ASCII digits whose last digit is
// the check digit of the first nine. It does not trim; callers do.
func Valid(s string) bool {
	if len(s) != length {
		return false
	}
	want, ok := CheckDigit(s[:length-1])
	return ok && int(s[length-1]-'0') == want && isDigit(s[length-1])
}
