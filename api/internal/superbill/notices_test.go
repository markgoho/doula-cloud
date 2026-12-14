package superbill_test

import (
	"testing"

	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

func (e *env) staffNotices(superbillID string) map[string]int {
	e.T.Helper()
	rows, err := e.DB.Admin.QueryContext(e.T.Context(),
		`SELECT recipient_staff_id::text, count(*) FROM staff_notice_outbox WHERE kind = 'superbill_issued' AND subject_id = $1 GROUP BY 1`, superbillID)
	if err != nil {
		e.T.Fatalf("read notices: %v", err)
	}
	defer func() { _ = rows.Close() }()
	got := map[string]int{}
	for rows.Next() {
		var id string
		var n int
		if err := rows.Scan(&id, &n); err != nil {
			e.T.Fatalf("scan: %v", err)
		}
		got[id] = n
	}
	if err := rows.Err(); err != nil {
		e.T.Fatalf("read notices: %v", err)
	}
	return got
}

func (e *env) lineBy(staffID *string) superbill.LineRequest {
	line := goodLine()
	line.ChargeCents = 1000
	line.Units = new(int)
	*line.Units = 1
	line.StaffID = staffID
	return line
}

func TestIssue_QueuesOneStaffNoticePerDistinctDoulaNamedOnALine(t *testing.T) {
	e := newEnv(t)
	e.payment(e.invoice(), "manual", 10000, nil)
	employee := testdb.SeedStaffAtPractice(t, e.DB, e.Practice.ID, "uid-employee", []string{"doula"}, "employee")
	contractor := testdb.SeedStaffAtPractice(t, e.DB, e.Practice.ID, "uid-contractor", []string{"doula"}, "contractor")
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, contractor)
	issuer := e.Staff.ID
	draft := e.startDraft()
	e.replace(draft.SuperbillID,
		e.lineBy(&issuer), e.lineBy(&employee), e.lineBy(&issuer), e.lineBy(&contractor), e.lineBy(nil))

	e.issueWithKey(draft.SuperbillID, issueKey)

	want := map[string]int{issuer: 1, employee: 1, contractor: 1}
	got := e.staffNotices(draft.SuperbillID)
	if len(got) != len(want) {
		t.Fatalf("notices = %v, want one each for %v", got, want)
	}
	for id := range want {
		if got[id] != 1 {
			t.Fatalf("notices = %v, want one each for %v", got, want)
		}
	}
}

func TestIssue_ARepeatedKeyQueuesNoExtraNotice(t *testing.T) {
	e := newEnv(t)
	draft := e.paidDraft()

	e.issueWithKey(draft.SuperbillID, issueKey)
	e.issueWithKey(draft.SuperbillID, issueKey)

	if got := e.staffNotices(draft.SuperbillID); len(got) != 1 || got[e.Staff.ID] != 1 {
		t.Fatalf("notices = %v, want exactly one, to the issuer", got)
	}
}

func (e *env) clientNotices(superbillID string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM superbill_notice_outbox WHERE superbill_id = $1`, superbillID)
}

func TestIssue_QueuesOneNoticeToAClientWhoCanSignInAndRepeatQueuesNone(t *testing.T) {
	e := newEnv(t)
	testdb.SeedPortalUser(t, e.DB, "uid-client", e.Engagement.Client.ID)
	draft := e.paidDraft()

	e.issueWithKey(draft.SuperbillID, issueKey)
	e.issueWithKey(draft.SuperbillID, issueKey)

	if n := e.clientNotices(draft.SuperbillID); n != 1 {
		t.Fatalf("client notices = %d, want 1", n)
	}
}

func TestIssue_QueuesNoNoticeToAClientWithNoPortalAccount(t *testing.T) {
	e := newEnv(t)
	draft := e.paidDraft()

	e.issueWithKey(draft.SuperbillID, issueKey)

	if n := e.clientNotices(draft.SuperbillID); n != 0 {
		t.Fatalf("client notices = %d, want 0", n)
	}
}

func TestIssue_ARefusedIssueQueuesNoNotice(t *testing.T) {
	e := newEnv(t)
	draft := e.startDraft()

	if status, _ := e.issueWith(draft.SuperbillID, issueKey); status != 409 {
		t.Fatalf("status = %d, want 409", status)
	}
	if got := e.staffNotices(draft.SuperbillID); len(got) != 0 || e.clientNotices(draft.SuperbillID) != 0 {
		t.Fatalf("notices = %v, want none", got)
	}
}
