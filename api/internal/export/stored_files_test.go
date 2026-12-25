package export_test

import (
	"context"
	"database/sql"
	"errors"
	"io"
	"net/http"
	"slices"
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

func (e *env) keep(path, content string) {
	e.T.Helper()
	if err := e.store.Put(e.T.Context(), path, "", strings.NewReader(content)); err != nil {
		e.T.Fatal(err)
	}
}

// contract adds a Contract, signed when path names its stored PDF.
func (e *env) contract(status, path string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin, `INSERT INTO contracts (engagement_id, status, prose, amount_cents, postpartum_minutes, hourly_cents, sent_at, signed_at, voided_at, signed_pdf_object_path)
		 VALUES ($1, $2::contract_status, 'Agreement.', 45000, 600, 4500, now(), CASE WHEN $3 <> '' THEN now() END, CASE WHEN $2 = 'voided' THEN now() END, NULLIF($3, '')) RETURNING id`,
		e.Engagement.ID, status, path)
}

func (e *env) messageWithFile(path, contentType string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin, `INSERT INTO messages (engagement_id, sender_type, sender_id, body, attachment_object_path, attachment_content_type, attachment_filename, attachment_byte_size)
		 VALUES ($1, 'staff', $2, 'See this', $3, $4, 'holiday photo.jpg', 9) RETURNING id`,
		e.Engagement.ID, e.Staff.ID, path, contentType)
}

// column is every value of one column of a file, sorted.
func column(t *testing.T, rows [][]string, name string) []string {
	t.Helper()
	at := indexOf(t, rows[0], name)
	var values []string
	for _, row := range rows[1:] {
		values = append(values, row[at])
	}
	slices.Sort(values)
	return values
}

func storedNames(files map[string]string) []string {
	var names []string
	for name := range files {
		for _, directory := range []string{"signed-contracts/", "message-files/", "payer-enrollment-forms/"} {
			if strings.HasPrefix(name, directory) {
				names = append(names, name)
			}
		}
	}
	slices.Sort(names)
	return names
}

func TestHandler_ExportCarriesSignedContractsVoidedOnesIncluded(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	e.keep("contracts/voided", "the voided PDF")
	e.keep("contracts/signed", "the signed PDF")
	e.keep("contracts/hours", "the hours PDF")
	voided := e.contract("voided", "contracts/voided")
	signed := e.contract("signed", "contracts/signed")
	hours := testdb.Scalar[string](t, e.DB.Admin, `INSERT INTO contract_added_hours (practice_id, engagement_id, contract_id, minutes, hourly_cents, amount_cents,
		     contract_amount_before_cents, contract_amount_after_cents, added_by, added_at)
		 VALUES ($1, $2, $3, 120, 4500, 9000, 45000, 54000, $4, now()) RETURNING id`, e.Practice.ID, e.Engagement.ID, signed, e.Staff.ID)
	e.Exec(`UPDATE contract_added_hours SET state = 'agreed', signed_at = now(), signer_full_name = 'Ada Client', signer_attestation = true,
		     signer_ip = '203.0.113.9', signed_pdf_object_path = 'contracts/hours'`)

	files := e.archive()

	want := map[string]string{
		"signed-contracts/" + voided + ".pdf": "the voided PDF",
		"signed-contracts/" + signed + ".pdf": "the signed PDF",
		"signed-contracts/" + hours + ".pdf":  "the hours PDF",
	}
	for name, content := range want {
		if files[name] != content {
			t.Errorf("%s = %q, want %q", name, files[name], content)
		}
	}
	if got := storedNames(files); len(got) != len(want) {
		t.Errorf("stored files = %v, want %d", got, len(want))
	}
	named := append(column(t, parseCSV(t, files["contract.csv"]), "signed_pdf_file"), column(t, parseCSV(t, files["contract_added_hours.csv"]), "signed_pdf_file")...)
	slices.Sort(named)
	if got := storedNames(files); !slices.Equal(named, got) {
		t.Errorf("the CSVs name %v, the archive holds %v", named, got)
	}
	if !strings.Contains(files["README.txt"], "signed-contracts/") || !strings.Contains(files["README.txt"], "message-files/") {
		t.Error("the README does not name the folders")
	}
}

func TestHandler_ExportNamesNoPDFForAContractNobodySigned(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	e.contract("sent", "")

	files := e.archive()

	if got := onlyRow(t, "contract.csv", parseCSV(t, files["contract.csv"])).get("signed_pdf_file"); got != "" {
		t.Errorf("signed_pdf_file = %q, want empty", got)
	}
	if got := storedNames(files); len(got) != 0 {
		t.Errorf("stored files = %v, want none", got)
	}
}

func TestHandler_ExportCarriesTheFilesSentWithMessages(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	e.keep("messages/photo", "the photo")
	photo := e.messageWithFile("messages/photo", "image/jpeg")
	e.Exec(`INSERT INTO messages (engagement_id, sender_type, sender_id, body) VALUES ($1, 'staff', $2, 'No file')`, e.Engagement.ID, e.Staff.ID)

	files := e.archive()

	name := "message-files/" + photo + ".jpeg"
	if files[name] != "the photo" {
		t.Errorf("%s = %q, want the stored file; have %v", name, files[name], storedNames(files))
	}
	if got := column(t, parseCSV(t, files["message.csv"]), "attachment_file"); !slices.Equal(got, []string{"", name}) {
		t.Errorf("attachment_file = %v, want %s and one empty", got, name)
	}
}

func TestHandler_ExportCarriesAnUploadedEnrollmentForm(t *testing.T) {
	e := newEnv(t)
	e.keep("enrollment-tasks/form", "the form")
	id := testdb.Scalar[string](t, e.DB.Admin, `INSERT INTO payer_enrollment_tasks (practice_id, enrollment_id, task_id, responsible_party, instructions, signed_copy_path, signed_copy_name, first_seen_at)
		 VALUES ($1, 'enr_1', 'task_1', 'provider', 'Sign it', 'enrollment-tasks/form', 'form.pdf', now()) RETURNING id`, e.Practice.ID)

	files := e.archive()

	name := "payer-enrollment-forms/" + id + ".pdf"
	if files[name] != "the form" {
		t.Errorf("%s = %q, want the stored form", name, files[name])
	}
	if got := onlyRow(t, "payer_enrollment_task.csv", parseCSV(t, files["payer_enrollment_task.csv"])).get("signed_copy_file"); got != name {
		t.Errorf("signed_copy_file = %q, want %q", got, name)
	}
}

func TestHandler_ExportLeavesOutAnErasedClientsFiles(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	e.keep("contracts/signed", "the signed PDF")
	e.keep("messages/photo", "the photo")
	e.contract("signed", "contracts/signed")
	e.messageWithFile("messages/photo", "image/jpeg")
	e.Exec(`UPDATE clients SET erased_at = now(), erased_by_kind = 'staff', erased_by_staff_id = $2 WHERE id = $1`, e.Engagement.Client.ID, e.Staff.ID)

	files := e.archive()

	if got := storedNames(files); len(got) != 0 {
		t.Errorf("stored files = %v, want none", got)
	}
	for file, name := range map[string]string{"contract.csv": "signed_pdf_file", "message.csv": "attachment_file"} {
		if got := onlyRow(t, file, parseCSV(t, files[file])).get(name); got != "" {
			t.Errorf("%s %s = %q, want empty", file, name, got)
		}
	}
}

func TestHandler_ExportSkipsAStoredFileThatIsGone(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	e.contract("signed", "contracts/gone")

	if got := storedNames(e.archive()); len(got) != 0 {
		t.Errorf("stored files = %v, want none", got)
	}
}

type brokenStore struct{ *objectstore.MemoryStore }

func (brokenStore) Get(context.Context, string) (io.ReadCloser, error) {
	return nil, errors.New("the store is down")
}

// A download cut short must reach the browser as a failed one, never as a
// whole file with documents missing.
func TestHandler_ExportBreaksTheDownloadWhenTheStoreFails(t *testing.T) {
	mount := func(g *staffauth.GatedRouter, _ *idempotency.Router, _ *sql.DB) {
		export.Mount(g, brokenStore{objectstore.NewMemoryStore()})
	}
	e := &env{Scene: fixture.NewScene(t, mount, fixture.SignedInAs(fixture.Owner()), fixture.WithEngagement())}
	e.contract("signed", "contracts/signed")

	resp := reqtest.Do(t, http.MethodGet, e.exportURL(), e.SignedIn)
	defer func() { _ = resp.Body.Close() }()

	if _, err := io.ReadAll(resp.Body); err == nil {
		t.Error("the download ended as if it were whole")
	}
}
