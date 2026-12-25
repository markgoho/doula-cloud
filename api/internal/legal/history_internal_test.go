package legal

import "testing"

func TestParseHistoryRefusesAFieldItDoesNotKnow(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("a misspelled field was read as if it were not there")
		}
	}()
	parseHistory([]byte(`{"terms":[{"effective":"2026-09-29","materiel":true,"change":"First version."}]}`))
}
