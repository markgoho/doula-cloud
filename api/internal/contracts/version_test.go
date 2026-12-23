package contracts_test

import (
	"bytes"
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (e *env) shownToTheClient() contracts.ContractResponse {
	e.T.Helper()
	return reqtest.Expect[contracts.ContractResponse](e.T, http.MethodGet, e.portalURL(""), http.StatusOK, e.AsClient)
}

func (e *env) signsWhatWasShown(shown contracts.ContractResponse) act {
	return e.act(http.MethodPost, e.portalURL("/sign"), e.AsClient, reqtest.JSON(contracts.SignContractRequest{
		FullLegalName: firstSigner, Attestation: true, ContractID: shown.ID, Version: shown.Version,
	}))
}

func (e *raceEnv) requireRefusal(got raceAnswer, message string) contracts.ContractResponse {
	e.T.Helper()
	var refused contracts.ContractChangedResponse
	if err := json.Unmarshal(got.body, &refused); err != nil {
		e.T.Fatalf("read the refusal %s: %v", got, err)
	}
	if got.status != http.StatusConflict || refused.Code != apierr.CodeContractChanged || refused.Message != message {
		e.T.Errorf("answer = %s, want 409 %s, %q", got, apierr.CodeContractChanged, message)
	}
	return refused.Conflict
}

func (e *raceEnv) requireChanged(got raceAnswer, wantVersion int64) contracts.ContractResponse {
	e.T.Helper()
	conflict := e.requireRefusal(got, contracts.MsgContractChanged)
	if conflict.Version != wantVersion || conflict.Status != contracts.StatusSent {
		e.T.Errorf("Contract to read again = %+v, want version %d, sent", conflict, wantVersion)
	}
	return conflict
}

func (e *raceEnv) requireNothingSigned() {
	e.T.Helper()
	e.requireActivity("contract_signed", 0)
	e.requireNoneQueued()
	if len(e.docs.puts) != 0 {
		e.T.Errorf("documents stored = %d, want none", len(e.docs.puts))
	}
	if n := testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM contracts WHERE engagement_id = $1 AND status = 'sent' AND signer_full_name IS NULL AND signed_at IS NULL AND signed_pdf_object_path IS NULL`,
		e.Engagement.ID); n != 1 {
		e.T.Error("the refused signature left something on the Contract")
	}
}

func TestSign_AfterThePriceChanged(t *testing.T) {
	e := newRaceEnv(t)
	testdb.SeedPracticeRate(t, e.DB, e.Practice.ID, "birth", 15000)
	e.seedContract(statusSent)
	shown := e.shownToTheClient()
	requireWon(t, e.changesTheRate()(), http.StatusOK)

	current := e.requireChanged(e.signsWhatWasShown(shown)(), 2)

	e.requireNothingSigned()
	if price := current.Values["price"]; !strings.HasPrefix(price, changedPrice) {
		t.Errorf("price to read again = %q, want %s", price, changedPrice)
	}
	requireWon(t, e.signsWhatWasShown(current)(), http.StatusOK)
	e.requireStatesVersion(2)
}

func TestSign_AnotherContractThanTheOneShown(t *testing.T) {
	e := newRaceEnv(t)
	replacedID, _ := seedPriorSignedContract(t, e.DB, e.Engagement.ID)
	seedContract(t, e.DB, e.Engagement.ID, statusSent, "Other terms entirely.")

	current := e.requireChanged(e.signsWhatWasShown(contracts.ContractResponse{ID: replacedID, Version: 1})(), 1)

	e.requireNothingSigned()
	if current.Prose != "Other terms entirely." || current.ID == replacedID {
		t.Errorf("Contract to read again = %+v, want the one that replaced it", current)
	}
}

func (e *raceEnv) requireStatesVersion(want int64) {
	e.T.Helper()
	if got := testdb.Scalar[int64](e.T, e.DB.Admin, `SELECT version FROM contracts WHERE engagement_id = $1`, e.Engagement.ID); got != want {
		e.T.Errorf("Contract version = %d, want %d", got, want)
	}
	if got := testdb.Scalar[int64](e.T, e.DB.Admin,
		`SELECT (diff ->> 'version')::bigint FROM activity WHERE subject_id = $1 AND action = 'contract_signed'`, e.Engagement.ID); got != want {
		e.T.Errorf("contract_signed version = %d, want %d", got, want)
	}
	pdf := reqtest.ExpectBody(e.T, http.MethodGet, e.portalURL("/pdf"), http.StatusOK, e.AsClient)
	if text, line := pdftext.Text(pdf), fmt.Sprintf("Contract version: %d\n", want); !strings.Contains(text, line) {
		e.T.Errorf("Signed PDF = %q, want %q", text, line)
	}
}

func TestContractVersion_CountsWhatAClientReads(t *testing.T) {
	e := newRaceEnv(t)
	e.seedDraft()
	version := func() int64 {
		return testdb.Scalar[int64](t, e.DB.Admin, `SELECT version FROM contracts WHERE engagement_id = $1`, e.Engagement.ID)
	}
	for _, step := range []struct {
		name string
		set  string
		want int64
	}{
		{"a Draft's edit", `amount_cents = 1`, 1},
		{"the send", `status = 'sent', sent_at = now()`, 1},
		{"the first open", `opened_at = now()`, 1},
		{"a write of the same terms", `amount_cents = 1`, 1},
		{"the amount", `amount_cents = 2`, 2},
		{"the text", `prose = 'New text'`, 3},
		{"a merge value", `merge_field_values = '{"client_name":"New"}'`, 4},
		{"a version set by hand", `version = 1`, 4},
		{"the signature", `status = 'signed', signed_at = now()`, 4},
		{"an Erasure of its values", `merge_field_values = '{}'`, 4},
	} {
		e.Exec(`UPDATE contracts SET `+step.set+` WHERE engagement_id = $1`, e.Engagement.ID)
		if got := version(); got != step.want {
			t.Errorf("after %s: version = %d, want %d", step.name, got, step.want)
		}
	}
}

// lateStore refuses its first upload, which lands only when land is called.
type lateStore struct {
	*objectstore.MemoryStore

	land func()
}

func (s *lateStore) Put(ctx context.Context, path, contentType string, r io.Reader) error {
	if s.land != nil {
		return s.MemoryStore.Put(ctx, path, contentType, r) //nolint:wrapcheck // a test double
	}
	body, err := io.ReadAll(r)
	if err != nil {
		return err //nolint:wrapcheck // a test double
	}
	s.land = func() { _ = s.MemoryStore.Put(ctx, path, contentType, bytes.NewReader(body)) }
	return errors.New("the connection was lost")
}

// newLateSignature is a Sent Contract whose first signature failed at its
// upload, which has not landed yet.
func newLateSignature(t *testing.T) (*env, *lateStore) {
	t.Helper()
	store := &lateStore{MemoryStore: objectstore.NewMemoryStore()}
	e := newEnv(t, withPortalLogin(), withStore(store))
	e.seedContract(statusSent)
	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL("/sign"), http.StatusInternalServerError, e.AsClient, e.signing(firstSigner, true))
	return e, store
}

func TestSign_ALateUploadDoesNotReplaceTheSignedPDF(t *testing.T) {
	e, store := newLateSignature(t)
	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL("/sign"), http.StatusOK, e.AsClient, e.signing(secondSigner, true))

	store.land()

	text := pdftext.Text(reqtest.ExpectBody(t, http.MethodGet, e.portalURL("/pdf"), http.StatusOK, e.AsClient))
	if !strings.Contains(text, secondSigner) || strings.Contains(text, firstSigner) {
		t.Errorf("Signed PDF = %q, want the one %s signed", text, secondSigner)
	}
}
