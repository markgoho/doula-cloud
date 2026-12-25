package ratelimit

import "testing"

func TestRefusal_SaysTheWaitInTheUnitAPersonWould(t *testing.T) {
	for seconds, wait := range map[int]string{
		1:     "1 minute",
		60:    "1 minute",
		61:    "2 minutes",
		3600:  "60 minutes",
		7200:  "2 hours",
		86400: "24 hours",
	} {
		if got, want := refusal(seconds), "Too many tries in a short time. Try again in "+wait+"."; got != want {
			t.Errorf("refusal(%d) = %q, want %q", seconds, got, want)
		}
	}
}
