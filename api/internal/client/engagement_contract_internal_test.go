package client

import (
	"database/sql"
	"encoding/json/v2"
	"testing"
	"time"
)

func TestNewEngagementContract_SendsOnlyWhatItsStateCarries(t *testing.T) {
	at := sql.NullTime{Time: time.Date(2026, 12, 1, 15, 0, 0, 0, time.UTC), Valid: true}
	tests := map[string]struct {
		state     string
		byErasure bool
		want      string
	}{
		"draft":             {ContractDraft, true, `{"state":"draft"}`},
		"sent":              {ContractSent, true, `{"state":"sent","sentAt":"2026-12-01T15:00:00Z"}`},
		"signed":            {ContractSigned, true, `{"state":"signed","signedAt":"2026-12-01T15:00:00Z"}`},
		"voided by erasure": {ContractVoided, true, `{"state":"voided","voidedByErasure":true}`},
		"voided by a Staff": {ContractVoided, false, `{"state":"voided"}`},
	}
	for name, c := range tests {
		t.Run(name, func(t *testing.T) {
			body, err := json.Marshal(newEngagementContract(c.state, at, at, c.byErasure))
			if err != nil {
				t.Fatal(err)
			}
			if string(body) != c.want {
				t.Errorf("body = %s, want %s", body, c.want)
			}
		})
	}
}
