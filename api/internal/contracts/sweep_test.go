package contracts_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/storedobject"
	"doula-cloud/api/internal/testdb"
)

func storedDocuments(t *testing.T, store objectstore.ObjectStore) []string {
	t.Helper()
	paths, err := store.List(t.Context(), "contracts/", "", 100)
	if err != nil {
		t.Fatalf("list the store: %v", err)
	}
	return paths
}

func requireStored(t *testing.T, store objectstore.ObjectStore, want ...string) {
	t.Helper()
	slices.Sort(want)
	if got := storedDocuments(t, store); !slices.Equal(got, want) {
		t.Errorf("stored documents = %q, want %q", got, want)
	}
}

func (e *env) sweeps() {
	e.T.Helper()
	e.DB.RunAsWorker(e.T, storedobject.Sweeper{Store: e.store, Prefix: storedobject.SignedPDFs}.ProcessPending)
}

// leavesUnnamed stores a document at name beside the Contract's own, as a
// signature that failed and could not delete it does.
func (e *env) leavesUnnamed(contractID, name string) string {
	e.T.Helper()
	path := "contracts/" + e.Engagement.ID + "/" + contractID + "/" + name
	e.storePDF(path, "%PDF-unnamed")
	return path
}

func TestSign_AFailureAfterTheUploadLeavesNoDocument(t *testing.T) {
	for _, tc := range []struct{ name, table, refusal string }{
		{"the Contract is not saved", "contracts", `status <> 'signed'`},
		{"the Activity entry is not saved", "activity", `action <> 'contract_signed'`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newRaceEnv(t)
			e.seedContract(statusSent)
			e.Exec(`ALTER TABLE ` + tc.table + ` ADD CONSTRAINT refused_by_test CHECK (` + tc.refusal + `)`)

			reqtest.ExpectStatus(t, http.MethodPost, e.portalURL("/sign"), http.StatusInternalServerError, e.AsClient, e.signing(firstSigner, true))

			if len(e.docs.puts) != 1 {
				t.Fatalf("uploads = %d, want 1: the failure came before the upload", len(e.docs.puts))
			}
			requireStored(t, e.docs)
			e.requireStatus(statusSent)

			e.Exec(`ALTER TABLE ` + tc.table + ` DROP CONSTRAINT refused_by_test`)
			reqtest.ExpectStatus(t, http.MethodPost, e.portalURL("/sign"), http.StatusOK, e.AsClient, e.signing(firstSigner, true))
			requireStored(t, e.docs, e.signRow().signedPDFObjectPath.String)
		})
	}
}

func TestSweep_DeletesOnlyWhatNoContractNames(t *testing.T) {
	e := newEnv(t, withPortalLogin())
	priorID, prior := seedPriorSignedContract(t, e.DB, e.Engagement.ID)
	fixedPath := "contracts/" + e.Engagement.ID + "/" + priorID + "/signed.pdf"
	e.Exec(`UPDATE contracts SET signed_pdf_object_path = $1 WHERE id = $2`, fixedPath, priorID)
	e.storePDF(fixedPath, priorSignedPDFBytes)
	e.storePDF(prior, "%PDF-unnamed")
	shown := e.seedAndSign()
	signed := testdb.Scalar[string](t, e.DB.Admin, `SELECT signed_pdf_object_path FROM contracts WHERE id = $1`, shown.ID)
	e.leavesUnnamed(shown.ID, "failed.pdf")
	elsewhere := []string{"contracts/" + e.Engagement.ID + "/00000000-0000-4000-8000-000000000000/lost.pdf", "contracts/unreadable.pdf"}
	for _, path := range elsewhere {
		e.storePDF(path, "%PDF")
	}
	attachment := "messages/" + e.Engagement.ID + "/" + shown.ID
	e.storePDF(attachment, "%PDF")

	e.sweeps()

	requireStored(t, e.store, append(elsewhere, fixedPath, signed)...)
	if _, err := e.store.Get(t.Context(), attachment); err != nil {
		t.Errorf("a Message attachment is gone: %v", err)
	}
}

func TestSignedPDF_StoredAtTheOldFixedPathIsServed(t *testing.T) {
	e := newEnv(t, withPortalLogin())
	contractID, _ := seedSignedContract(t, e.DB, e.Engagement.ID)
	path := "contracts/" + e.Engagement.ID + "/" + contractID + "/signed.pdf"
	e.Exec(`UPDATE contracts SET signed_pdf_object_path = $1 WHERE id = $2`, path, contractID)
	e.storePDF(path, priorSignedPDFBytes)

	requirePDF(t, e.portalURL("/pdf"), e.AsClient, priorSignedPDFBytes)
}

// pausingStore runs uploaded after an upload lands and before the signature
// that made it can go on.
type pausingStore struct {
	*objectstore.MemoryStore

	uploaded func()
}

func (s *pausingStore) Put(ctx context.Context, path, contentType string, r io.Reader) error {
	if err := s.MemoryStore.Put(ctx, path, contentType, r); err != nil {
		return fmt.Errorf("put: %w", err)
	}
	s.uploaded()
	return nil
}

func TestSweep_DuringASignatureKeepsItsDocument(t *testing.T) {
	store := &pausingStore{MemoryStore: objectstore.NewMemoryStore()}
	e := newEnv(t, withPortalLogin(), withStore(store))
	e.DB.OptOutOfOneConnectionPool("the sweep overlaps the signature on purpose, each on its own connection")
	e.seedContract(statusSent)
	during := 0
	store.uploaded = func() {
		e.sweeps()
		during = len(storedDocuments(t, store))
	}

	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL("/sign"), http.StatusOK, e.AsClient, e.signing(firstSigner, true))

	if during != 1 {
		t.Fatalf("documents during the signature = %d, want the one just uploaded", during)
	}
	e.sweeps()
	requireStored(t, store, e.signRow().signedPDFObjectPath.String)
}

func TestSweep_ALateUploadOfAFailedSignature(t *testing.T) {
	e, store := newLateSignature(t)
	store.land()
	if n := len(storedDocuments(t, store)); n != 1 {
		t.Fatalf("documents after the late upload = %d, want 1", n)
	}

	e.sweeps()

	requireStored(t, store)
}

func TestSweep_AfterTheClientOrThePracticeIsGone(t *testing.T) {
	for _, tc := range []struct {
		name string
		goes func(e *raceEnv)
	}{
		{"an Erasure", func(e *raceEnv) { requireWon(e.T, e.erases()(), http.StatusOK) }},
		{"a final deletion", func(e *raceEnv) {
			e.Exec(`UPDATE practices SET deletion_requested_at = now() - interval '31 days', deletion_requested_by = $2, deletion_finalize_at = now() - interval '1 day' WHERE id = $1`, e.Practice.ID, e.Staff.ID)
			e.Exec(`INSERT INTO practice_deletion_outbox (practice_id, act, next_attempt_at) VALUES ($1, 'finalize', now() - interval '1 minute')`, e.Practice.ID)
			e.finalDeletion()()
			if n := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM practices WHERE id = $1 AND deleted_at IS NOT NULL`, e.Practice.ID); n != 1 {
				e.T.Fatal("the final deletion did not finish")
			}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newRaceEnv(t)
			signedID, signed := e.seedSignedAndStored()
			e.leavesUnnamed(signedID, "failed.pdf")
			tc.goes(e)

			e.sweeps()

			requireStored(t, e.docs, signed)
		})
	}
}

func TestSweep_RefusedOutsideTheWorkerDoor(t *testing.T) {
	e := newEnv(t)
	contractID, signed := e.seedSignedAndStored()
	unnamed := e.leavesUnnamed(contractID, "failed.pdf")

	err := storedobject.Sweeper{Store: e.store, Prefix: storedobject.SignedPDFs}.ProcessPending(t.Context(), e.DB.BeginAs(t))

	if err == nil || !strings.Contains(err.Error(), "row-level security") {
		t.Errorf("sweep = %v, want it refused", err)
	}
	requireStored(t, e.store, signed, unnamed)
}

// undeletable refuses to delete the one path it holds.
type undeletable struct {
	*objectstore.MemoryStore

	path string
}

func (s undeletable) Delete(ctx context.Context, path string) error {
	if path == s.path {
		return errors.New("simulated store failure")
	}
	return s.MemoryStore.Delete(ctx, path) //nolint:wrapcheck // a test double
}

func TestSweep_ReportsAStoreThatFails(t *testing.T) {
	t.Run("to list", func(t *testing.T) {
		e := newEnv(t, withStore(failingStore{}))
		if err := (storedobject.Sweeper{Store: e.store, Prefix: storedobject.SignedPDFs}).ProcessPending(t.Context(), e.DB.BeginAs(t, testdb.NotificationWorker())); err == nil {
			t.Error("sweep = nil, want the failure")
		}
	})
	t.Run("to delete one, and deletes the rest", func(t *testing.T) {
		store := &undeletable{MemoryStore: objectstore.NewMemoryStore()}
		e := newEnv(t, withStore(store))
		contractID, _ := seedSignedContract(t, e.DB, e.Engagement.ID)
		store.path = e.leavesUnnamed(contractID, "a.pdf")
		e.leavesUnnamed(contractID, "b.pdf")

		if err := (storedobject.Sweeper{Store: store, Prefix: storedobject.SignedPDFs}).ProcessPending(t.Context(), e.DB.BeginAs(t, testdb.NotificationWorker())); err == nil {
			t.Error("sweep = nil, want the failure")
		}
		requireStored(t, store, store.path)
	})
}
