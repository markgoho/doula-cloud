package consultationrequest_test

import (
	"database/sql"
	"testing"
	"time"

	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/fixture"
)

const (
	stateWaiting = "waiting"
	stateExpired = "expired"
)

type requestRow struct {
	state      string
	decidedAt  sql.NullTime
	decidedBy  sql.NullString
	removedAt  sql.NullTime
	name       sql.NullString
	email      sql.NullString
	phone      sql.NullString
	message    sql.NullString
	digest     sql.NullString
	receivedAt time.Time
}

func (e *env) request(id string) requestRow {
	e.t.Helper()
	var r requestRow
	if err := e.db.Admin.QueryRowContext(e.t.Context(),
		`SELECT state::text, decided_at, decided_by_staff_id, details_removed_at, name, email, phone, message, dedupe_digest, received_at
		   FROM consultation_requests WHERE id = $1`, id,
	).Scan(&r.state, &r.decidedAt, &r.decidedBy, &r.removedAt, &r.name, &r.email, &r.phone, &r.message, &r.digest, &r.receivedAt); err != nil {
		e.t.Fatalf("read request: %v", err)
	}
	return r
}

func (e *env) onlyRequestID() string {
	e.t.Helper()
	var id string
	if err := e.db.Admin.QueryRowContext(e.t.Context(),
		`SELECT id FROM consultation_requests WHERE practice_id = $1 AND state = 'waiting'`, e.practiceID,
	).Scan(&id); err != nil {
		e.t.Fatalf("read the waiting request: %v", err)
	}
	return id
}

func TestExpirer_ARequestWaitingNinetyDaysLosesItsDetailsAndExpires(t *testing.T) {
	e := newEnv(t)
	e.send("nobody answers")
	id := e.onlyRequestID()

	e.advance(consultationrequest.Retention - time.Second)
	e.drain(consultationrequest.Expirer{})
	if got := e.request(id); got.state != stateWaiting || !got.name.Valid {
		t.Fatalf("a request one second short of 90 days = %+v, want untouched", got)
	}

	e.advance(time.Second)
	e.drain(consultationrequest.Expirer{})

	got := e.request(id)
	if got.state != stateExpired {
		t.Fatalf("state = %q, want expired", got.state)
	}
	if !got.decidedAt.Valid || !got.decidedAt.Time.Equal(e.clockNow()) || !got.removedAt.Valid || !got.removedAt.Time.Equal(e.clockNow()) {
		t.Errorf("decided_at = %v, details_removed_at = %v, want both %v", got.decidedAt, got.removedAt, e.clockNow())
	}
	for field, v := range map[string]sql.NullString{
		"decided_by_staff_id": got.decidedBy, "name": got.name, "email": got.email,
		"phone": got.phone, "message": got.message, "dedupe_digest": got.digest,
	} {
		if v.Valid {
			t.Errorf("%s = %q after expiry, want NULL", field, v.String)
		}
	}
}

func TestExpirer_ARequestAtEightyNineDaysIsUntouched(t *testing.T) {
	e := newEnv(t)
	e.send("eighty-nine days")
	id := e.onlyRequestID()

	e.advance(89 * 24 * time.Hour)
	e.drain(consultationrequest.Expirer{})

	if got := e.request(id); got.state != stateWaiting || got.name.String == "" || got.message.String == "" {
		t.Errorf("request at 89 days = %+v, want untouched", got)
	}
}

func TestExpirer_WritesTheSystemsActivityRow(t *testing.T) {
	e := newEnv(t)
	e.send("nobody answers")
	id := e.onlyRequestID()

	e.advance(consultationrequest.Retention)
	e.drain(consultationrequest.Expirer{})
	e.drain(consultationrequest.Expirer{})

	var kind, action, actor, practice string
	var at time.Time
	var staff sql.NullString
	if err := e.db.Admin.QueryRowContext(t.Context(),
		`SELECT subject_kind, action, actor_kind::text, actor_staff_id, practice_id::text, created_at
		   FROM activity WHERE subject_id = $1 AND action <> 'consultation_request_received'`, id,
	).Scan(&kind, &action, &actor, &staff, &practice, &at); err != nil {
		t.Fatalf("read the activity row (one, however many sweeps ran): %v", err)
	}
	if kind != "consultation_request" || action != "consultation_request_expired" || actor != "system" || staff.Valid {
		t.Errorf("activity = (%s, %s, %s, %v), want the system's consultation_request_expired", kind, action, actor, staff)
	}
	if practice != e.practiceID || !at.Equal(e.clockNow()) {
		t.Errorf("activity practice = %s at %v, want %s at %v", practice, at, e.practiceID, e.clockNow())
	}
}

func TestExpirer_LeavesAnAddedOrDismissedRequestAlone(t *testing.T) {
	e := newEnv(t)
	p := fixture.PracticeRecord{ID: e.practiceID}
	client := fixture.Client(t, e.db, p)
	old := e.clockNow().Add(-200 * 24 * time.Hour)

	var added, dismissed string
	if err := e.db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO consultation_requests (practice_id, message, received_at, state, decided_at, decided_by_staff_id, client_id)
		 VALUES ($1, 'kept', $2, 'added', $2, $3, $4) RETURNING id`,
		e.practiceID, old, e.owner.ID, client.ID,
	).Scan(&added); err != nil {
		t.Fatalf("seed added request: %v", err)
	}
	if err := e.db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO consultation_requests (practice_id, received_at, state, decided_at, decided_by_staff_id, dismissal_reason, details_removed_at)
		 VALUES ($1, $2, 'dismissed', $2, $3, 'duplicate', $2) RETURNING id`,
		e.practiceID, old, e.owner.ID,
	).Scan(&dismissed); err != nil {
		t.Fatalf("seed dismissed request: %v", err)
	}

	e.drain(consultationrequest.Expirer{})

	if got := e.request(added); got.state != "added" || got.message.String != "kept" || got.decidedBy.String != e.owner.ID {
		t.Errorf("added request = %+v, want untouched", got)
	}
	if got := e.request(dismissed); got.state != "dismissed" || got.decidedBy.String != e.owner.ID {
		t.Errorf("dismissed request = %+v, want untouched", got)
	}
	if n := e.count(`SELECT count(*) FROM activity WHERE subject_kind = 'consultation_request'`); n != 0 {
		t.Errorf("activity rows = %d, want 0", n)
	}
}

func TestExpirer_ExpiresEveryPracticesRequests(t *testing.T) {
	a := newEnv(t)
	a.send("practice a")
	idA := a.onlyRequestID()
	b := newEnv(t)
	b.send("practice b")
	idB := b.onlyRequestID()

	a.advance(consultationrequest.Retention)
	a.drain(consultationrequest.Expirer{})

	if got := a.request(idA).state; got != stateExpired {
		t.Errorf("the first Practice's request = %q, want expired", got)
	}
	if got := b.request(idB).state; got != stateWaiting {
		t.Errorf("another database's request = %q, want untouched", got)
	}
}

func TestExpireFunctionRefusesACallerWithoutTheWorkerDoor(t *testing.T) {
	e := newEnv(t)
	for _, q := range []string{
		`SELECT consultation_request_expire(now(), now())`,
		`SELECT sweep_consultation_request_rate_limits(now())`,
	} {
		if _, err := e.db.App.ExecContext(t.Context(), q); err == nil {
			t.Errorf("%s ran without the worker door, want a refusal", q)
		}
	}
}

func (e *env) bucketRows() int {
	return e.count(`SELECT count(*) FROM rate_limit_buckets WHERE key LIKE $1`, consultationrequest.BucketPrefix+"%")
}

func TestBucketSweeper_DeletesThisEndpointsRowsOnceADayOldAndNothingElse(t *testing.T) {
	e := newEnv(t)
	e.send("one")
	if e.bucketRows() == 0 {
		t.Fatalf("no bucket under %q after a request", consultationrequest.BucketPrefix)
	}
	e.exec(`INSERT INTO rate_limit_buckets (key, window_start, count) VALUES ('staff_login:ip:203.0.113.9', $1, 3)`,
		e.clockNow().Add(-72*time.Hour))
	e.exec(`INSERT INTO rate_limit_refusals (endpoint, dimension, key_value, created_at)
	        VALUES ('consultation_request_ip_hour', 'ip', '203.0.113.7', $1),
	               ('consultation_request_ip_hour', 'ip', '203.0.113.8', $2),
	               ('staff_login', 'ip', '203.0.113.9', $1)`,
		e.clockNow().Add(-time.Hour), e.clockNow().Add(-48*time.Hour))

	e.advance(23 * time.Hour)
	e.drain(consultationrequest.BucketSweeper{})
	if e.bucketRows() == 0 {
		t.Errorf("this endpoint's buckets were deleted at 23 hours, want kept until a day old")
	}

	e.advance(2 * time.Hour)
	e.drain(consultationrequest.BucketSweeper{})

	if got := e.bucketRows(); got != 0 {
		t.Errorf("this endpoint's buckets after a day = %d, want 0", got)
	}
	if got := e.count(`SELECT count(*) FROM rate_limit_buckets WHERE key LIKE 'staff\_login%'`); got != 1 {
		t.Errorf("another endpoint's buckets = %d, want untouched (1)", got)
	}
	if got := e.count(`SELECT count(*) FROM rate_limit_refusals WHERE endpoint LIKE 'consultation\_request\_%'`); got != 0 {
		t.Errorf("this endpoint's refusals = %d, want 0 (every one is over a day old by now)", got)
	}
	if got := e.count(`SELECT count(*) FROM rate_limit_refusals WHERE endpoint = 'staff_login'`); got != 1 {
		t.Errorf("another endpoint's refusals = %d, want untouched (1)", got)
	}
}

func TestBucketSweeper_KeepsARefusalUnderADayOld(t *testing.T) {
	e := newEnv(t)
	e.exec(`INSERT INTO rate_limit_refusals (endpoint, dimension, key_value, created_at)
	        VALUES ('consultation_request_ip_day', 'ip', '203.0.113.7', $1)`, e.clockNow().Add(-time.Hour))

	e.drain(consultationrequest.BucketSweeper{})

	if got := e.count(`SELECT count(*) FROM rate_limit_refusals WHERE key_value = '203.0.113.7'`); got != 1 {
		t.Errorf("a refusal an hour old = %d rows, want kept", got)
	}
}

func TestBucketSweeper_SweepsTheKeysTheEndpointActuallyWrites(t *testing.T) {
	e := newEnv(t)
	e.send("one")
	for _, key := range []string{
		consultationrequest.BucketIPHour + ":ip:",
		consultationrequest.BucketIPDay + ":ip:",
		consultationrequest.BucketPracticeHour + ":slug:" + slug,
	} {
		if got := e.count(`SELECT count(*) FROM rate_limit_buckets WHERE key LIKE $1`, key+"%"); got == 0 {
			t.Errorf("no bucket with key prefix %q: the sweep's pattern may have drifted from the keys", key)
		}
	}
}
