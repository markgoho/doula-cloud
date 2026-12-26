package client_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	consentDay       = "2026-01-05"
	notedDay         = "2026-01-06"
	dayBeforeConsent = "2026-01-04"
	farFuture        = "2999-01-01"
)

func (c *cast) recordConsent(t *testing.T, uid, clientID string, req client.TelehealthConsentRequest) (int, client.TelehealthConsent, string) {
	t.Helper()
	srv, session := c.serve(t, uid)
	defer srv.Close()
	resp := reqtest.Do(t, http.MethodPost, c.url(srv, "/clients/"+clientID+"/telehealth-consents"), reqtest.Session(session), reqtest.JSON(req))
	defer resp.Body.Close()
	raw := reqtest.ReadBody(t, resp)
	var got client.TelehealthConsent
	if resp.StatusCode == http.StatusCreated {
		if err := json.Unmarshal(raw, &got); err != nil {
			t.Fatal(err)
		}
	}
	return resp.StatusCode, got, string(raw)
}

func (c *cast) exec(t *testing.T, statement string, args ...any) {
	t.Helper()
	if _, err := c.DB.Admin.ExecContext(t.Context(), statement, args...); err != nil {
		t.Fatal(err)
	}
}

func wantRefused(t *testing.T, status int, raw, want string) {
	t.Helper()
	if status != http.StatusBadRequest || !strings.Contains(raw, want) {
		t.Errorf("%d %s, want %q", status, raw, want)
	}
}

func (c *cast) refusesOnceErased(t *testing.T, clientID string, record func() int) {
	t.Helper()
	c.exec(t, `UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id = $1`, clientID)
	if status := record(); status != http.StatusConflict {
		t.Errorf("recording on an erased record answers %d, want %d", status, http.StatusConflict)
	}
}

func TestTelehealthConsent_IsAskedForWhereThePayerAsksAndShowsWhoRecordedIt(t *testing.T) {
	c := newCast(t)
	clientID := c.notesClient(t)
	if got := c.detailOf(t, c.OwnerUID, clientID).TelehealthConsent; got != nil {
		t.Fatalf("a Client with no payer is asked for %+v", got)
	}
	engagementID := testdb.Scalar[string](t, c.DB.Admin, `SELECT id FROM engagements WHERE client_id = $1`, clientID)
	c.exec(t, `INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, member_id, sex, effective_from)
		VALUES ($1, $2, 'medicaid_ffs', 'NY', 'AB12345C', 'F', '2026-01-01')`, c.PracticeID, engagementID)
	if got := c.detailOf(t, c.OwnerUID, clientID).TelehealthConsent; got == nil || got.OnRecord != nil || got.PayerName != "New York Medicaid" || len(got.Tell) != 3 {
		t.Fatalf("asked = %+v", got)
	}

	status, saved, raw := c.recordConsent(t, c.AttachedUID, clientID, client.TelehealthConsentRequest{AgreedOn: consentDay, NotedOn: notedDay, Given: client.ConsentSpoken})
	if status != http.StatusCreated || saved.AgreedOn != consentDay || saved.NotedOn != notedDay || saved.Given != client.ConsentSpoken || saved.RecordedByName == "" || saved.RecordedAt.IsZero() {
		t.Fatalf("recorded %d %+v %s", status, saved, raw)
	}
	if status, _, raw := c.recordConsent(t, c.OwnerUID, clientID, client.TelehealthConsentRequest{AgreedOn: dayBeforeConsent, NotedOn: dayBeforeConsent, Given: client.ConsentWritten}); status != http.StatusCreated {
		t.Fatalf("recorded again: %d %s", status, raw)
	}
	if got := c.detailOf(t, c.OwnerUID, clientID).TelehealthConsent; got.OnRecord == nil || got.OnRecord.AgreedOn != dayBeforeConsent || got.OnRecord.NotedOn != dayBeforeConsent || got.OnRecord.Given != client.ConsentWritten {
		t.Fatalf("on record = %+v", got.OnRecord)
	}
	if n := testdb.Scalar[int](t, c.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'telehealth_consent_recorded' AND subject_id = $1 AND actor_staff_id IS NOT NULL`, clientID); n != 2 {
		t.Errorf("activity rows = %d", n)
	}
	if _, page, _ := c.activityPage(t, c.OwnerUID, clientID, ""); len(page.Items) < 2 || page.Items[0].NotedOn != dayBeforeConsent || page.Items[1].NotedOn != notedDay {
		t.Errorf("activity = %+v", page.Items)
	}

	c.exec(t, `UPDATE payer_periods SET kind = 'private_pay', jurisdiction = NULL, member_id = NULL, sex = NULL WHERE engagement_id = $1`, engagementID)
	if got := c.detailOf(t, c.OwnerUID, clientID).TelehealthConsent; got == nil || got.PayerName != "" || got.OnRecord == nil {
		t.Errorf("a consent on record is hidden when no payer asks: %+v", got)
	}
}

func TestTelehealthConsent_RefusesADayThatCannotBeAndAnErasedRecord(t *testing.T) {
	c := newCast(t)
	clientID := c.notesClient(t)
	for want, req := range map[string]client.TelehealthConsentRequest{
		client.MsgConsentGivenNeeded: {AgreedOn: consentDay},
		client.MsgConsentDayNeeded:   {Given: client.ConsentSpoken},
		client.MsgConsentDayFuture:   {Given: client.ConsentSpoken, AgreedOn: farFuture},
		client.MsgNotedDayNeeded:     {Given: client.ConsentSpoken, AgreedOn: consentDay},
		client.MsgNotedDayFuture:     {Given: client.ConsentSpoken, AgreedOn: consentDay, NotedOn: farFuture},
		client.MsgNotedDayEarly:      {Given: client.ConsentSpoken, AgreedOn: consentDay, NotedOn: dayBeforeConsent},
	} {
		status, _, raw := c.recordConsent(t, c.OwnerUID, clientID, req)
		wantRefused(t, status, raw, want)
	}
	c.refusesOnceErased(t, clientID, func() int {
		status, _, _ := c.recordConsent(t, c.OwnerUID, clientID, client.TelehealthConsentRequest{AgreedOn: consentDay, NotedOn: notedDay, Given: client.ConsentSpoken})
		return status
	})
}
