package practicedeletion_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (e *env) refusedForExport() {
	e.T.Helper()
	resp := e.call(http.MethodPost, true)
	defer func() { _ = resp.Body.Close() }()
	reqtest.RequireStatus(e.T, resp, http.StatusConflict)
	if got := apierrtest.Decode(e.T, resp); got.Code != apierr.CodeExportRequired || got.Message != practicedeletion.MsgExportFirst {
		e.T.Fatalf("refusal = %+v, want %s", got, apierr.CodeExportRequired)
	}
	if requestedAt, _, _, _ := practiceDeletionState(e.T, e.DB, e.Practice.ID); requestedAt != nil {
		e.T.Fatal("the deletion started despite the refusal")
	}
	if !callJSON[practicedeletion.StatusResponse](e, http.MethodGet, false, http.StatusOK).NeedsExport {
		e.T.Fatal("the status says no export is needed, and the start was refused for one")
	}
}

type requestedDiff struct {
	ExportActivityID string `json:"exportActivityId"`
	MovingToGiven    bool   `json:"movingToGiven"`
}

func (e *env) requestedDiff() (requestedDiff, string) {
	e.T.Helper()
	raw := testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT diff::text FROM activity WHERE practice_id = $1 AND action = 'practice_deletion_requested'`, e.Practice.ID)
	var diff requestedDiff
	if err := json.Unmarshal([]byte(raw), &diff); err != nil {
		e.T.Fatalf("diff %s: %v", raw, err)
	}
	return diff, raw
}

// The Deletion waits for an archive (#1462, ADR-0031), starts once there is
// one, and its own Activity row names the export that let it start.
func TestInitiateHandler_WaitsForAnExport(t *testing.T) {
	e := newEnv(t, fixture.Owner())
	e.refusedForExport()

	exportID := testdb.SeedExport(t, e.DB, e.Practice.ID)
	if callJSON[practicedeletion.StatusResponse](e, http.MethodGet, false, http.StatusOK).NeedsExport {
		t.Fatal("the status still asks for an export")
	}
	e.expect(http.MethodPost, true, http.StatusOK)

	if diff, raw := e.requestedDiff(); diff.ExportActivityID != exportID || diff.MovingToGiven {
		t.Fatalf("diff = %s, want export %s and no answer given", raw, exportID)
	}
}

// Something changed after the archive was made, so it no longer holds
// everything.
func TestInitiateHandler_AnExportFromBeforeAChangeIsRefused(t *testing.T) {
	e := newEnv(t, fixture.Owner())
	testdb.SeedExport(t, e.DB, e.Practice.ID)
	e.Exec(`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind)
	        VALUES ($1, 'practice', $1, 'practice_name_changed', '{}', 'system')`, e.Practice.ID)
	e.refusedForExport()
}

// Settling an Invoice changes what the archive holds, so the Owner hears of
// the Invoice first.
func TestInitiateHandler_AnUnsettledInvoiceIsRefusedBeforeAMissingExport(t *testing.T) {
	e := newEnv(t, fixture.Owner())
	testdb.SeedUnsettledInvoice(t, e.DB, e.Practice.ID)
	resp := e.call(http.MethodPost, true)
	defer func() { _ = resp.Body.Close() }()
	reqtest.RequireStatus(t, resp, http.StatusConflict)
	if got := apierrtest.Decode(t, resp).Code; got != apierr.CodeFailedPrecondition {
		t.Fatalf("code = %s, want %s", got, apierr.CodeFailedPrecondition)
	}
}

func (e *env) start(body string, want int) []byte {
	e.T.Helper()
	return reqtest.ExpectBody(e.T, http.MethodPost, e.PracticeURL("/deletion"), want, e.SignedIn,
		reqtest.Header("X-Confirmed", "true"), reqtest.RawJSON([]byte(body)))
}

func (e *env) movingTo() *string {
	e.T.Helper()
	return testdb.Scalar[*string](e.T, e.DB.Admin, `SELECT deletion_moving_to FROM practices WHERE id = $1`, e.Practice.ID)
}

// #1401: the answer is kept on the Deletion, the Activity row says only that
// there was one, no mail follows, and a restore takes it back.
func TestInitiateHandler_KeepsWhatThePracticeIsMovingTo(t *testing.T) {
	e := newEnv(t, fixture.Owner())
	testdb.SeedExport(t, e.DB, e.Practice.ID)
	e.start(`{"movingTo": "  A spreadsheet  "}`, http.StatusOK)

	if got := e.movingTo(); got == nil || *got != "A spreadsheet" {
		t.Fatalf("deletion_moving_to = %v, want the trimmed answer", got)
	}
	if diff, raw := e.requestedDiff(); !diff.MovingToGiven || strings.Contains(raw, "spreadsheet") {
		t.Fatalf("diff = %s, want that an answer was given and not the answer", raw)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM practice_deletion_outbox WHERE practice_id = $1 AND next_attempt_at <= now()`, e.Practice.ID); n != 0 {
		t.Fatalf("%d outbox rows are due the moment a deletion starts, want none", n)
	}

	e.restore()
	if got := e.movingTo(); got != nil {
		t.Fatalf("deletion_moving_to = %q after a restore, want none", *got)
	}
}

func TestInitiateHandler_MovingToRefusals(t *testing.T) {
	e := newEnv(t, fixture.Owner())
	testdb.SeedExport(t, e.DB, e.Practice.ID)
	e.start(`{`, http.StatusBadRequest)
	raw := e.start(`{"movingTo": "`+strings.Repeat("é", practicedeletion.MaxMovingTo+1)+`"}`, http.StatusBadRequest)
	var refusal apierr.APIError
	if err := json.Unmarshal(raw, &refusal); err != nil {
		t.Fatalf("body %s: %v", raw, err)
	}
	if got := refusal.Details["movingTo"]; got != practicedeletion.MsgMovingToTooLong {
		t.Fatalf("details = %q, want %q", got, practicedeletion.MsgMovingToTooLong)
	}
	e.start(`{"movingTo": "  "}`, http.StatusOK)
	if got := e.movingTo(); got != nil {
		t.Fatalf("deletion_moving_to = %q for a blank answer, want none", *got)
	}
}
