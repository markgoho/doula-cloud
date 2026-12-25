package export_test

import (
	"context"
	"database/sql"
	"errors"
	"io"
	"strings"
	"testing"

	"doula-cloud/api/internal/export"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

func (e *env) put(path, contents string) {
	e.T.Helper()
	if err := e.store.Put(e.T.Context(), path, "", strings.NewReader(contents)); err != nil {
		e.T.Fatal(err)
	}
}

// seedSignedContract stores a signed Contract's PDF, voided or not, and
// returns the Contract's id.
func (e *env) seedSignedContract(engagementID, status, contents string) string {
	e.T.Helper()
	path := "contracts/" + engagementID + "/" + status + ".pdf"
	e.put(path, contents)
	return testdb.Scalar[string](e.T, e.DB.Admin, `INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at, voided_at, signed_pdf_object_path)
		 VALUES ($1, $2::text::contract_status, 'Agreement.', 45000, now(), now(), CASE WHEN $2::text = 'voided' THEN now() END, $3) RETURNING id`, engagementID, status, path)
}

// seedAttachment stores a file a Client attached to a Message, and returns
// the Message's id.
func (e *env) seedAttachment(engagement fixture.EngagementRecord, contentType, filename, contents string) string {
	e.T.Helper()
	path := "messages/" + engagement.ID + "/" + filename
	e.put(path, contents)
	return testdb.Scalar[string](e.T, e.DB.Admin, `INSERT INTO messages (engagement_id, sender_type, sender_id, attachment_object_path, attachment_content_type, attachment_byte_size, attachment_filename)
		 VALUES ($1, 'client', $2, $3, $4, $5, $6) RETURNING id`, engagement.ID, engagement.Client.ID, path, contentType, len(contents), filename)
}

func (e *env) column(file, column string) map[string]string {
	e.T.Helper()
	rows := e.csvFile(file)
	byID := map[string]string{}
	for _, cells := range rows[1:] {
		row := csvRow{t: e.T, header: rows[0], cells: cells}
		byID[row.get("id")] = row.get(column)
	}
	return byID
}

func TestHandler_ExportCarriesEverySignedContractVoidedIncluded(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	voided := e.seedSignedContract(e.Engagement.ID, "voided", "the first pdf")
	signed := e.seedSignedContract(e.Engagement.ID, "signed", "the second pdf")
	draft := testdb.Scalar[string](t, e.DB.Admin, `INSERT INTO contracts (engagement_id, status, prose, amount_cents) VALUES ($1, 'draft', 'Agreement.', 45000) RETURNING id`,
		e.AnotherEngagement().ID)

	files, named := e.archive(), e.column("contract.csv", "signed_pdf_file")

	for id, want := range map[string]string{voided: "the first pdf", signed: "the second pdf"} {
		if named[id] != "signed-contracts/"+id+".pdf" || files[named[id]] != want {
			t.Errorf("contract.csv names %q, which holds %q, want %q", named[id], files[named[id]], want)
		}
	}
	if named[draft] != "" {
		t.Errorf("contract.csv names %q for a Contract nobody signed", named[draft])
	}
	if !strings.Contains(files["README.txt"], "signed-contracts/") {
		t.Error("README does not name the folder of signed Contracts")
	}
}

func TestHandler_ExportCarriesTheSignedPDFOfAddedHours(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	contractID := testdb.Scalar[string](t, e.DB.Admin, `INSERT INTO contracts (engagement_id, status, prose, amount_cents, postpartum_minutes, hourly_cents, sent_at, signed_at)
		 VALUES ($1, 'signed', 'Agreement.', 45000, 600, 4500, now(), now()) RETURNING id`, e.Engagement.ID)
	e.put("contracts/hours.pdf", "the added hours")
	e.Exec(`INSERT INTO contract_added_hours (practice_id, engagement_id, contract_id, minutes, hourly_cents, amount_cents,
		     contract_amount_before_cents, contract_amount_after_cents, added_by, added_at)
		 VALUES ($1, $2, $3, 120, 4500, 9000, 45000, 54000, $4, now())`, e.Practice.ID, e.Engagement.ID, contractID, e.Staff.ID)
	e.Exec(`UPDATE contract_added_hours SET state = 'agreed', signed_at = now(), signer_full_name = 'Ada Client', signer_attestation = true,
		     signer_ip = '203.0.113.9', signed_pdf_object_path = 'contracts/hours.pdf'`)

	file := onlyRow(t, "contract_added_hours.csv", e.csvFile("contract_added_hours.csv")).get("signed_pdf_file")

	if !strings.HasPrefix(file, "signed-added-hours/") || e.archive()[file] != "the added hours" {
		t.Fatalf("contract_added_hours.csv names %q, which holds %q", file, e.archive()[file])
	}
}

func TestHandler_ExportCarriesEachMessageAttachment(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	// Two files of one name, and one name that would climb out of the folder.
	photo := e.seedAttachment(e.Engagement, "image/jpeg", "scan.jpeg", "a photo")
	pdf := e.seedAttachment(e.Engagement, "application/pdf", "../../scan.pdf", "a letter")
	words := testdb.Scalar[string](t, e.DB.Admin, `INSERT INTO messages (engagement_id, sender_type, sender_id, body) VALUES ($1, 'client', $2, 'Hello') RETURNING id`,
		e.Engagement.ID, e.Engagement.Client.ID)

	files, named := e.archive(), e.column("message.csv", "attachment_file")

	for id, want := range map[string][2]string{photo: {".jpg", "a photo"}, pdf: {".pdf", "a letter"}} {
		if named[id] != "message-attachments/"+id+want[0] || files[named[id]] != want[1] {
			t.Errorf("message.csv names %q, which holds %q, want %v", named[id], files[named[id]], want)
		}
	}
	if named[words] != "" {
		t.Errorf("message.csv names %q for a Message with no attachment", named[words])
	}
}

func TestHandler_ExportCarriesTheSignedCopyOfAPayerEnrollmentTask(t *testing.T) {
	e := newEnv(t)
	e.put("enrollment-tasks/copy.pdf", "the signed copy")
	e.Exec(`INSERT INTO payer_enrollment_tasks (practice_id, enrollment_id, task_id, responsible_party, signed_copy_path, signed_copy_name, uploaded_by, uploaded_at, first_seen_at)
	        VALUES ($1, 'enr_123', 'task_1', 'provider', 'enrollment-tasks/copy.pdf', 'signed.pdf', $2, now(), now())`, e.Practice.ID, e.Staff.ID)

	file := onlyRow(t, "payer_enrollment_task.csv", e.csvFile("payer_enrollment_task.csv")).get("signed_copy_file")

	if !strings.HasPrefix(file, "payer-enrollment-copies/") || e.archive()[file] != "the signed copy" {
		t.Fatalf("payer_enrollment_task.csv names %q, which holds %q", file, e.archive()[file])
	}
}

func TestHandler_AnErasedClientsFilesAreNotInTheExport(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	contractID := e.seedSignedContract(e.Engagement.ID, "signed", "her contract")
	messageID := e.seedAttachment(e.Engagement, "image/png", "her.png", "her photo")
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)

	for name, contents := range e.archive() {
		if strings.Contains(contents, "her contract") || strings.Contains(contents, "her photo") {
			t.Errorf("%s carries an erased Client's file", name)
		}
	}
	if got := e.column("contract.csv", "signed_pdf_file")[contractID]; got != "" {
		t.Errorf("contract.csv names %q for an erased Client", got)
	}
	if got := e.column("message.csv", "attachment_file")[messageID]; got != "" {
		t.Errorf("message.csv names %q for an erased Client", got)
	}
}

func TestHandler_ExportNeverCarriesAnotherPracticesFiles(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	other := fixture.Engagement(t, e.DB, fixture.Practice(t, e.DB))
	e.seedSignedContract(other.ID, "signed", "their contract")
	e.seedAttachment(other, "image/png", "their.png", "their photo")

	for name, contents := range e.archive() {
		if strings.Contains(contents, "their contract") || strings.Contains(contents, "their photo") {
			t.Errorf("%s carries another Practice's file", name)
		}
	}
}

// failingStore answers every read with a fault of its own.
type failingStore struct{ *objectstore.MemoryStore }

func (failingStore) Get(context.Context, string) (io.ReadCloser, error) {
	return nil, errors.New("the bucket did not answer")
}

func TestHandler_AStoreThatFailsBreaksTheDownloadOff(t *testing.T) {
	mount := func(g *staffauth.GatedRouter, _ *idempotency.Router, _ *sql.DB) {
		export.Mount(g, failingStore{objectstore.NewMemoryStore()})
	}
	e := &env{Scene: fixture.NewScene(t, mount, fixture.SignedInAs(fixture.Owner()), fixture.WithEngagement()), store: objectstore.NewMemoryStore()}
	e.seedSignedContract(e.Engagement.ID, "signed", "a contract")

	resp := reqtest.Get(t, e.exportURL(), e.SignedIn)
	defer func() { _ = resp.Body.Close() }()

	if _, err := io.Copy(io.Discard, resp.Body); !errors.Is(err, io.ErrUnexpectedEOF) {
		t.Fatalf("reading the archive ended with %v, want the connection cut so the browser reports a failed download", err)
	}
}
