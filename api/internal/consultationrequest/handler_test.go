package consultationrequest_test

import (
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/testdb"
)

func requireRedirect(t *testing.T, resp answer, want string) {
	t.Helper()
	if resp.status != http.StatusSeeOther {
		t.Fatalf("status = %d, want 303", resp.status)
	}
	if got := resp.header.Get("Location"); got != want {
		t.Fatalf("Location = %q, want %q", got, want)
	}
}

func requireReceived(t *testing.T, resp answer) {
	t.Helper()
	var got consultationrequest.Response
	if err := json.Unmarshal(resp.body, &got); err != nil || resp.status != http.StatusOK || !got.Received {
		t.Fatalf("answer = %d %s, want 200 received (%v)", resp.status, resp.body, err)
	}
}

func jsonBody(v url.Values) string {
	body, err := json.Marshal(map[string]string{
		fName: v.Get(fName), fEmail: v.Get(fEmail), fPhone: v.Get(fPhone), fMessage: v.Get(fMessage),
	})
	if err != nil {
		panic(err)
	}
	return string(body)
}

func TestAFormPostStoresOneWaitingRequestAndQueuesAnEmailForEachOwnerAndAdmin(t *testing.T) {
	e := newEnv(t)

	requireRedirect(t, e.postForm(slug, valid()), sentURL)

	var (
		name, email, phone, message, state string
		receivedAt                         time.Time
		digest                             sql.NullString
		decided                            sql.NullTime
	)
	if err := e.db.Admin.QueryRowContext(t.Context(),
		`SELECT name, email, phone, message, state::text, received_at, dedupe_digest, decided_at
		   FROM consultation_requests WHERE practice_id = $1`, e.practiceID,
	).Scan(&name, &email, &phone, &message, &state, &receivedAt, &digest, &decided); err != nil {
		t.Fatalf("read the request: %v", err)
	}
	if name != danaName || email != danaEmail || phone != danaPhone ||
		message != "We are due in March and want a birth doula." || state != "waiting" {
		t.Errorf("stored = %q %q %q %q %q", name, email, phone, message, state)
	}
	if !receivedAt.Equal(opened) {
		t.Errorf("received_at = %v, want the request clock's %v", receivedAt, opened)
	}
	if !digest.Valid || decided.Valid {
		t.Errorf("digest valid = %v and decided_at valid = %v, want a digest and no decision", digest.Valid, decided.Valid)
	}

	got := testdb.Column[string](t, e.db.Admin,
		`SELECT staff_id::text FROM consultation_request_outbox WHERE status = 'pending' ORDER BY 1`)
	want := []string{e.owner.ID, e.admin.ID}
	if len(got) != 2 || (got[0] != want[0] || got[1] != want[1]) && (got[0] != want[1] || got[1] != want[0]) {
		t.Errorf("outbox recipients = %v, want the Owner and the Admin %v and not the Doula", got, want)
	}
	if n := e.count(`SELECT count(*) FROM consultation_request_outbox WHERE next_attempt_at = $1 AND created_at = $1`, opened); n != 2 {
		t.Errorf("%d outbox rows are due at the request clock, want 2", n)
	}
	var action, actor, diff string
	var at time.Time
	var staff, client sql.NullString
	if err := e.db.Admin.QueryRowContext(t.Context(),
		`SELECT a.action, a.actor_kind::text, a.actor_staff_id, a.actor_client_id, a.diff::text, a.created_at
		   FROM activity a JOIN consultation_requests r ON r.id = a.subject_id
		  WHERE a.subject_kind = 'consultation_request' AND a.practice_id = $1`, e.practiceID,
	).Scan(&action, &actor, &staff, &client, &diff, &at); err != nil {
		t.Fatalf("read the one arrival entry: %v", err)
	}
	if action != "consultation_request_received" || actor != "system" || staff.Valid || client.Valid {
		t.Errorf("arrival = (%s, %s, staff %v, client %v), want the system's consultation_request_received", action, actor, staff, client)
	}
	if diff != "{}" || !at.Equal(opened) {
		t.Errorf("arrival diff = %s at %v, want {} at the request clock's %v: the sender's details stay on the request", diff, at, opened)
	}
}

func TestAJSONPostAnswersReceivedAndStoresTheSameRow(t *testing.T) {
	e := newEnv(t)

	resp := e.postJSON(slug, jsonBody(valid()))
	requireReceived(t, resp)
	if got := resp.header.Get("Cache-Control"); got != "no-store" {
		t.Errorf("Cache-Control = %q, want no-store", got)
	}
	if e.requests() != 1 || e.outbox() != 2 {
		t.Errorf("rows = %d requests and %d outbox, want 1 and 2", e.requests(), e.outbox())
	}
}

func TestAnEmptyPhoneAndMessageAreStoredAsNoValueAndALineBreakIsOne(t *testing.T) {
	e := newEnv(t)

	v := url.Values{fName: {" Dana "}, fEmail: {" Dana@Example.com "}, fPhone: {"  "}, fMessage: {""}}
	requireRedirect(t, e.postForm(slug, v), sentURL)
	var name, email string
	var phone, message sql.NullString
	if err := e.db.Admin.QueryRowContext(t.Context(),
		`SELECT name, email, phone, message FROM consultation_requests`).Scan(&name, &email, &phone, &message); err != nil {
		t.Fatalf("read: %v", err)
	}
	if name != danaGiven || email != "Dana@Example.com" || phone.Valid || message.Valid {
		t.Errorf("stored name %q email %q phone %v message %v, want trimmed text as typed and no phone or message", name, email, phone, message)
	}

	v = valid()
	v.Set(fEmail, "second@example.com")
	v.Set(fMessage, "line one\r\nline two\rline three")
	requireRedirect(t, e.postForm(slug, v), sentURL)
	got := testdb.Scalar[string](t, e.db.Admin, `SELECT message FROM consultation_requests WHERE email = 'second@example.com'`)
	if got != "line one\nline two\nline three" {
		t.Errorf("message = %q, want every line break stored as a line feed", got)
	}
}

func TestEveryFieldIsHeldToItsLengthByCharactersAndTheDatabaseHoldsTheSame(t *testing.T) {
	e := newEnv(t)
	addr := func(n int) string { return strings.Repeat("a", n-len("@example.com")) + "@example.com" }

	cases := map[string]struct {
		field   string
		fits    string
		tooLong string
	}{
		"a name":    {fName, strings.Repeat("é", 100), strings.Repeat("é", 101)},
		"an email":  {fEmail, addr(254), addr(255)},
		"a phone":   {fPhone, "+1 2 3 4 5 6 7 8 9 0 1 2 3 4 5", "+1  2 3 4 5 6 7 8 9 0 1 2 3 4 5"},
		"a message": {fMessage, strings.Repeat("ü", 1000), strings.Repeat("ü", 1001)},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			v := valid()
			v.Set(fEmail, "someone@example.com")
			v.Set(c.field, c.fits)
			e.advance(25 * time.Hour)
			requireReceived(t, e.postJSON(slug, jsonBody(v), from("10.1.0."+fmt.Sprint(len(name)))))

			v.Set(c.field, c.tooLong)
			resp := e.postJSON(slug, jsonBody(v), from("10.2.0."+fmt.Sprint(len(name))))
			refusal := resp.apiError(t)
			if resp.status != http.StatusUnprocessableEntity || refusal.Code != apierr.CodeInvalidArgument {
				t.Fatalf("status = %d code = %s, want 422 INVALID_ARGUMENT", resp.status, refusal.Code)
			}
			if len(refusal.Details) != 1 || refusal.Details[c.field] == "" {
				t.Errorf("details = %v, want one entry keyed %q", refusal.Details, c.field)
			}
		})
	}

	refused := func(column, value string) testdb.Write {
		return testdb.Write{
			Query: `INSERT INTO consultation_requests (practice_id, name, email, ` + column + `, dedupe_digest, received_at)
			        VALUES ($1, 'Dana', 'dana@example.com', $2, repeat('a', 64), now())`,
			Args: []any{e.practiceID, value},
		}
	}
	testdb.RequireRefused(t, e.db, "consultation_requests_phone_length", map[string]testdb.Write{"phone 31": refused("phone", strings.Repeat("5", 31))})
	testdb.RequireRefused(t, e.db, "consultation_requests_message_length", map[string]testdb.Write{"message 1001": refused("message", strings.Repeat("ü", 1001))})
	testdb.RequireRefused(t, e.db, "consultation_requests_name_length", map[string]testdb.Write{
		"name 101": {Query: `INSERT INTO consultation_requests (practice_id, name, email, dedupe_digest, received_at) VALUES ($1, $2, 'dana@example.com', repeat('a', 64), now())`, Args: []any{e.practiceID, strings.Repeat("é", 101)}},
	})
	testdb.RequireRefused(t, e.db, "consultation_requests_email_length", map[string]testdb.Write{
		"email 255": {Query: `INSERT INTO consultation_requests (practice_id, name, email, dedupe_digest, received_at) VALUES ($1, 'Dana', $2, repeat('a', 64), now())`, Args: []any{e.practiceID, addr(255)}},
	})
}

func TestAMissingOrMalformedFieldIsRefusedWithAMessageForEachAndTheFormGoesToTheNotSentPage(t *testing.T) {
	e := newEnv(t)

	cases := map[string]struct {
		change func(url.Values)
		field  string
	}{
		"no name":           {func(v url.Values) { v.Set(fName, "  ") }, fName},
		"no email":          {func(v url.Values) { v.Set(fEmail, "") }, fEmail},
		"email without @":   {func(v url.Values) { v.Set(fEmail, "dana.example.com") }, fEmail},
		"email with name":   {func(v url.Values) { v.Set(fEmail, "Dana <dana@example.com>") }, fEmail},
		"email with space":  {func(v url.Values) { v.Set(fEmail, "da na@example.com") }, fEmail},
		"email no dot":      {func(v url.Values) { v.Set(fEmail, "dana@localhost") }, fEmail},
		"name line break":   {func(v url.Values) { v.Set(fName, "Dana\nWhitfield") }, fName},
		"phone nul":         {func(v url.Values) { v.Set(fPhone, "585\x00555") }, fPhone},
		"phone too short":   {func(v url.Values) { v.Set(fPhone, "555-0199") }, fPhone},
		"phone with words":  {func(v url.Values) { v.Set(fPhone, "585 555 0199 ext 3") }, fPhone},
		"message control":   {func(v url.Values) { v.Set(fMessage, "hello\x07") }, fMessage},
		"message bad UTF-8": {func(v url.Values) { v.Set(fMessage, "hello\xff") }, fMessage},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			e.advance(time.Hour + time.Second)
			v := valid()
			c.change(v)

			requireRedirect(t, e.postForm(slug, v, from("10.3.0.1")), notSentURL)

			if strings.Contains(v.Get(fMessage), "\xff") {
				return
			}
			resp := e.postJSON(slug, jsonBody(v), from("10.3.0.2"))
			refusal := resp.apiError(t)
			if resp.status != http.StatusUnprocessableEntity || refusal.Details[c.field] == "" {
				t.Errorf("status = %d details = %v, want 422 with a message for %q", resp.status, refusal.Details, c.field)
			}
		})
	}
	if e.requests() != 0 {
		t.Errorf("%d requests stored, want none", e.requests())
	}
}

func TestEachOfTheFieldsAtOnceAreAllNamed(t *testing.T) {
	e := newEnv(t)

	resp := e.postJSON(slug, `{"name":"","email":"nope","phone":"`+strings.Repeat("1", 31)+`","message":"`+strings.Repeat("m", 1001)+`"}`)
	refusal := resp.apiError(t)
	if resp.status != http.StatusUnprocessableEntity || len(refusal.Details) != 4 || refusal.Message == "" {
		t.Errorf("status = %d details = %v, want 422 naming all four fields", resp.status, refusal.Details)
	}
}

func TestALinkThatIsClosedAnswers404ToJSONAndTheClosedPageToAForm(t *testing.T) {
	e := newEnv(t)
	inDeletionWindow := func() {
		e.exec(`UPDATE practices SET deletion_requested_at = $2::timestamptz, deletion_finalize_at = $2::timestamptz + interval '30 days',
		               deletion_requested_by = $3 WHERE id = $1`, e.practiceID, opened, e.owner.ID)
	}

	t.Run("unknown slug", func(t *testing.T) {
		resp := e.postJSON("no-such-doulas", jsonBody(valid()))
		if resp.status != http.StatusNotFound || resp.apiError(t).Code != apierr.CodeNotFound {
			t.Errorf("status = %d, want 404 NOT_FOUND", resp.status)
		}
		requireRedirect(t, e.postForm("no-such-doulas", valid(), from("10.4.0.1")), closedURL)
	})

	t.Run("a slug that cannot be one", func(t *testing.T) {
		for _, bad := range []string{"Rochester-Doulas", "rochester_doulas", "-rochester", strings.Repeat("a", 200)} {
			if resp := e.postJSON(bad, jsonBody(valid()), from("10.4.0.2")); resp.status != http.StatusNotFound {
				t.Errorf("slug %q: status = %d, want 404", bad, resp.status)
			}
		}
	})

	t.Run("link off", func(t *testing.T) {
		e.linkOff()
		if resp := e.postJSON(slug, jsonBody(valid()), from("10.4.0.3")); resp.status != http.StatusNotFound {
			t.Errorf("status = %d, want 404", resp.status)
		}
		requireRedirect(t, e.postForm(slug, valid(), from("10.4.0.4")), closedURL)
	})

	t.Run("no row at all", func(t *testing.T) {
		e.exec(`DELETE FROM practice_request_links WHERE practice_id = $1`, e.practiceID)
		if resp := e.postJSON(slug, jsonBody(valid()), from("10.4.0.5")); resp.status != http.StatusNotFound {
			t.Errorf("status = %d, want 404", resp.status)
		}
	})

	t.Run("deletion window", func(t *testing.T) {
		e.linkOn()
		inDeletionWindow()
		if resp := e.postJSON(slug, jsonBody(valid()), from("10.4.0.6")); resp.status != http.StatusNotFound {
			t.Errorf("status = %d, want 404", resp.status)
		}
		requireRedirect(t, e.postForm(slug, valid(), from("10.4.0.7")), closedURL)
	})

	if e.requests() != 0 || e.outbox() != 0 {
		t.Errorf("rows = %d requests and %d outbox, want none", e.requests(), e.outbox())
	}
}

func TestTurningTheLinkOffRefusesTheNextRequestAtOnceAndOnAcceptsAgain(t *testing.T) {
	e := newEnv(t)
	requireRedirect(t, e.postForm(slug, valid()), sentURL)

	e.linkOff()
	v := valid()
	v.Set(fEmail, "next@example.com")
	requireRedirect(t, e.postForm(slug, v, from("10.5.0.1")), closedURL)

	e.linkOn()
	requireRedirect(t, e.postForm(slug, v, from("10.5.0.2")), sentURL)
	if e.requests() != 2 {
		t.Errorf("%d requests stored, want 2", e.requests())
	}
}

func TestAPageStillPendingOrFailedStillAcceptsRequests(t *testing.T) {
	e := newEnv(t)
	for i, state := range []string{"pending", "failed"} {
		e.exec(`UPDATE practice_request_links SET page_state = $2::practice_page_state WHERE practice_id = $1`, e.practiceID, state)
		v := valid()
		v.Set(fEmail, fmt.Sprintf("p%d@example.com", i))
		requireRedirect(t, e.postForm(slug, v, from(fmt.Sprintf("10.6.0.%d", i))), sentURL)
	}
	if e.requests() != 2 {
		t.Errorf("%d requests stored, want 2", e.requests())
	}
}

func TestAFilledHoneypotAnswersSuccessAndStoresAndQueuesNothing(t *testing.T) {
	e := newEnv(t)

	v := valid()
	v.Set("website", "https://spam.example")
	requireRedirect(t, e.postForm(slug, v), sentURL)

	body := jsonBody(v)
	body = strings.TrimSuffix(body, "}") + `,"website":"https://spam.example"}`
	requireReceived(t, e.postJSON(slug, body, from("10.7.0.1")))

	v.Set(fEmail, "not an email")
	requireRedirect(t, e.postForm(slug, v, from("10.7.0.2")), sentURL)

	requireRedirect(t, e.postForm("no-such-doulas", v, from("10.7.0.3")), "https://doula.cloud/p/no-such-doulas/request/sent")

	if e.requests() != 0 || e.outbox() != 0 {
		t.Errorf("rows = %d requests and %d outbox, want none", e.requests(), e.outbox())
	}
}

func TestARepeatWithinADayAnswersTheSameSuccessAndStoresAndQueuesNothingMore(t *testing.T) {
	e := newEnv(t)
	requireRedirect(t, e.postForm(slug, valid()), sentURL)

	shouted := valid()
	shouted.Set(fEmail, "DANA@EXAMPLE.COM")
	shouted.Set(fName, "Dana W.")
	shouted.Set(fPhone, "")
	requireRedirect(t, e.postForm(slug, shouted, from("10.8.0.1")), sentURL)
	requireReceived(t, e.postJSON(slug, jsonBody(valid()), from("10.8.0.2")))
	if e.requests() != 1 || e.outbox() != 2 {
		t.Fatalf("rows = %d requests and %d outbox, want 1 and 2", e.requests(), e.outbox())
	}

	other := valid()
	other.Set(fMessage, "A different message.")
	requireRedirect(t, e.postForm(slug, other, from("10.8.0.3")), sentURL)
	if e.requests() != 2 {
		t.Errorf("%d requests stored after a different message, want 2", e.requests())
	}

	e.advance(24*time.Hour + time.Second)
	requireRedirect(t, e.postForm(slug, valid(), from("10.8.0.4")), sentURL)
	if e.requests() != 3 || e.outbox() != 6 {
		t.Errorf("rows = %d requests and %d outbox after a day, want 3 and 6", e.requests(), e.outbox())
	}
}

func TestARequestThatIsNoLongerWaitingIsNotARepeat(t *testing.T) {
	e := newEnv(t)
	requireRedirect(t, e.postForm(slug, valid()), sentURL)
	e.exec(`UPDATE consultation_requests SET state = 'dismissed', decided_at = $2, decided_by_staff_id = $3,
	               dismissal_reason = 'duplicate', details_removed_at = $2, name = NULL, email = NULL, phone = NULL,
	               message = NULL, dedupe_digest = NULL WHERE practice_id = $1`, e.practiceID, opened, e.owner.ID)

	requireRedirect(t, e.postForm(slug, valid(), from("10.9.0.1")), sentURL)
	if e.requests() != 2 {
		t.Errorf("%d requests stored, want a new one after the first was dismissed", e.requests())
	}
}

func TestTwoIdenticalPostsAtOnceStoreOneRequest(t *testing.T) {
	e := newEnv(t)

	var wg sync.WaitGroup
	for i := range 8 {
		wg.Go(func() {
			resp := e.postJSON(slug, jsonBody(valid()), from(fmt.Sprintf("10.10.0.%d", i)))
			if resp.status != http.StatusOK {
				t.Errorf("status = %d, want 200", resp.status)
			}
		})
	}
	wg.Wait()
	if e.requests() != 1 || e.outbox() != 2 {
		t.Errorf("rows = %d requests and %d outbox, want 1 and 2", e.requests(), e.outbox())
	}
}

func TestABodyOverSixteenKilobytesAndAContentTypeOtherThanTheTwoAreRefused(t *testing.T) {
	e := newEnv(t)

	huge := `{"name":"Dana","email":"dana@example.com","message":"` + strings.Repeat("x", consultationrequest.MaxBodyBytes) + `"}`
	resp := e.postJSON(slug, huge)
	if resp.status != http.StatusRequestEntityTooLarge || resp.apiError(t).Code != apierr.CodePayloadTooLarge {
		t.Errorf("status = %d, want 413 PAYLOAD_TOO_LARGE", resp.status)
	}
	hugeForm := url.Values{fName: {"Dana"}, fEmail: {danaEmail}, fMessage: {strings.Repeat("x", consultationrequest.MaxBodyBytes)}}
	requireRedirect(t, e.postForm(slug, hugeForm, from("10.11.0.1")), notSentURL)

	for name, contentType := range map[string]string{
		"plain text":   "text/plain",
		"multipart":    "multipart/form-data; boundary=x",
		"none":         "",
		"latin1 form":  "application/x-www-form-urlencoded; charset=iso-8859-1",
		"xml":          "application/xml",
		"json variant": "application/ld+json",
	} {
		t.Run(name, func(t *testing.T) {
			e.advance(time.Hour + time.Second)
			resp := e.do(slug, contentType, jsonBody(valid()), from("10.11.0.2"))
			if resp.status != http.StatusUnsupportedMediaType || resp.apiError(t).Code != apierr.CodeInvalidArgument {
				t.Errorf("status = %d, want 415 INVALID_ARGUMENT", resp.status)
			}
		})
	}

	requireReceived(t, e.do(slug, "application/json; charset=UTF-8", jsonBody(valid()), from("10.11.0.3")))
	if e.requests() != 1 {
		t.Errorf("%d requests stored, want only the one well-formed post", e.requests())
	}
}

func TestABodyThatIsNotWhatItsContentTypeSaysIsRefused(t *testing.T) {
	e := newEnv(t)

	resp := e.postJSON(slug, `{"name":`)
	if resp.status != http.StatusBadRequest || resp.apiError(t).Code != apierr.CodeInvalidArgument {
		t.Errorf("status = %d, want 400 INVALID_ARGUMENT", resp.status)
	}
	resp = e.postJSON(slug, "{\"name\":\"\xff\"}", from("10.12.0.1"))
	if resp.status != http.StatusBadRequest {
		t.Errorf("invalid UTF-8: status = %d, want 400", resp.status)
	}
	resp = e.postJSON(slug, `{"name":["Dana"]}`, from("10.12.0.2"))
	if resp.status != http.StatusBadRequest {
		t.Errorf("a name that is a list: status = %d, want 400", resp.status)
	}
	requireRedirect(t, e.do(slug, "application/x-www-form-urlencoded", "name=%zz", from("10.12.0.3")), notSentURL)
}

func TestMoreThanFivePostsAnHourFromOneAddressAreRefusedAndTheFormGoesToTheTryLaterPage(t *testing.T) {
	e := newEnv(t)
	for i := range 5 {
		v := valid()
		v.Set(fEmail, fmt.Sprintf("a%d@example.com", i))
		requireRedirect(t, e.postForm(slug, v, from("10.20.0.1")), sentURL)
	}

	v := valid()
	v.Set(fEmail, "a6@example.com")
	resp := e.postForm(slug, v, from("10.20.0.1"))
	requireRedirect(t, resp, tryLaterURL)
	if resp.header.Get("Retry-After") == "" || resp.header.Get("Content-Type") != "" {
		t.Errorf("Retry-After = %q Content-Type = %q, want a wait and no body type", resp.header.Get("Retry-After"), resp.header.Get("Content-Type"))
	}

	resp = e.postJSON(slug, jsonBody(v), from("10.20.0.1"))
	refusal := resp.apiError(t)
	if resp.status != http.StatusTooManyRequests || refusal.Code != apierr.CodeRateLimited {
		t.Errorf("status = %d code = %s, want 429 RATE_LIMITED", resp.status, refusal.Code)
	}

	requireRedirect(t, e.postForm(slug, v, from("10.20.0.2")), sentURL)
	if e.requests() != 6 {
		t.Errorf("%d requests stored, want the five and the other address's one", e.requests())
	}

	e.advance(time.Hour + time.Second)
	v.Set(fEmail, "a7@example.com")
	requireRedirect(t, e.postForm(slug, v, from("10.20.0.1")), sentURL)
}

func TestMoreThanTwentyPostsADayFromOneAddressAreRefused(t *testing.T) {
	e := newEnv(t)
	n := 0
	send := func() answer {
		n++
		v := valid()
		v.Set(fEmail, fmt.Sprintf("d%d@example.com", n))
		return e.postForm(slug, v, from("10.21.0.1"))
	}
	for hour := range 4 {
		for range 5 {
			requireRedirect(t, send(), sentURL)
		}
		_ = hour
		e.advance(time.Hour + time.Second)
	}
	requireRedirect(t, send(), tryLaterURL)
	if e.requests() != 20 {
		t.Errorf("%d requests stored, want 20", e.requests())
	}
}

func TestMoreThanThirtyPostsAnHourToOnePracticeAreRefusedWhateverTheAddress(t *testing.T) {
	e := newEnv(t)
	for i := range 30 {
		v := valid()
		v.Set(fEmail, fmt.Sprintf("p%d@example.com", i))
		requireRedirect(t, e.postForm(slug, v, from(fmt.Sprintf("10.30.0.%d", i))), sentURL)
	}
	v := valid()
	v.Set(fEmail, "p31@example.com")
	requireRedirect(t, e.postForm(slug, v, from("10.31.0.1")), tryLaterURL)
	resp := e.postJSON(slug, jsonBody(v), from("10.31.0.2"))
	if resp.status != http.StatusTooManyRequests {
		t.Errorf("status = %d, want 429", resp.status)
	}

	if n := e.count(`SELECT count(*) FROM rate_limit_buckets WHERE key LIKE $1`, consultationrequest.BucketPrefix+"%"); n < 31 {
		t.Errorf("%d buckets under %q, want one for each address and one for the Practice", n, consultationrequest.BucketPrefix)
	}
}

func TestAnAddressOverItsOwnCapDoesNotSpendThePracticesCap(t *testing.T) {
	e := newEnv(t)
	for i := range 12 {
		v := valid()
		v.Set(fEmail, fmt.Sprintf("s%d@example.com", i))
		e.postForm(slug, v, from("10.32.0.1"))
	}
	var spent int
	if err := e.db.Admin.QueryRowContext(t.Context(),
		`SELECT count FROM rate_limit_buckets WHERE key = $1`, consultationrequest.BucketPracticeHour+":slug:"+slug).Scan(&spent); err != nil {
		t.Fatalf("read the Practice's bucket: %v", err)
	}
	if spent != 5 {
		t.Errorf("the Practice's bucket counts %d, want only the 5 that got past the address's cap", spent)
	}
}

func TestAWrongOriginIsRefused403ToBothContentTypesAndNoOriginPasses(t *testing.T) {
	e := newEnv(t)

	for name, bad := range map[string]string{
		"another site":    "https://evil.example",
		"the app":         appOrigin,
		"an opaque page":  "null",
		"the right host":  "http://doula.cloud",
		"with a trailing": "https://doula.cloud/",
	} {
		t.Run(name, func(t *testing.T) {
			resp := e.postJSON(slug, jsonBody(valid()), origin(bad))
			if resp.status != http.StatusForbidden || resp.apiError(t).Code != apierr.CodeForbidden {
				t.Errorf("JSON: status = %d, want 403 FORBIDDEN", resp.status)
			}
			resp = e.postForm(slug, valid(), origin(bad))
			if resp.status != http.StatusForbidden || resp.header.Get("Location") != "" {
				t.Errorf("form: status = %d Location = %q, want a plain 403 and no redirect", resp.status, resp.header.Get("Location"))
			}
		})
	}
	if e.requests() != 0 {
		t.Errorf("%d requests stored by a wrong origin, want none", e.requests())
	}

	requireReceived(t, e.postJSON(slug, jsonBody(valid()), noOrigin(), from("10.40.0.1")))
}

func TestTheHandlerNeverReadsACookie(t *testing.T) {
	e := newEnv(t)
	elsewhere := fixtureStaffElsewhere(t, e)

	withValid := e.postForm(slug, valid(), withSession(elsewhere))
	requireRedirect(t, withValid, sentURL)
	v := valid()
	v.Set(fEmail, "nocookie@example.com")
	requireRedirect(t, e.postForm(slug, v, from("10.41.0.1")), sentURL)
	garbage := valid()
	garbage.Set(fEmail, "garbage@example.com")
	requireRedirect(t, e.postForm(slug, garbage, from("10.41.0.2"), withSession("not-a-session")), sentURL)

	got := testdb.Column[string](t, e.db.Admin, `SELECT practice_id::text FROM consultation_requests`)
	if len(got) != 3 || got[0] != e.practiceID || got[1] != e.practiceID || got[2] != e.practiceID {
		t.Errorf("requests belong to %v, want all three to the link's own Practice %s whatever session came with them", got, e.practiceID)
	}
	if setCookie := withValid.header.Get("Set-Cookie"); setCookie != "" {
		t.Errorf("Set-Cookie = %q, want none", setCookie)
	}
}

func TestAppRuntimeCanNeitherInsertNorDeleteARequestAndTheFunctionIsTheOnlyDoor(t *testing.T) {
	e := newEnv(t)
	requireRedirect(t, e.postForm(slug, valid()), sentURL)

	tx := e.db.BeginAs(t, testdb.Practice(e.practiceID))
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(t.Context(), `DELETE FROM consultation_requests`); err == nil {
		t.Error("app_runtime deleted a request, want the grant to refuse it")
	}
	_ = tx.Rollback()

	tx = e.db.BeginAs(t, testdb.Practice(e.practiceID))
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(t.Context(),
		`INSERT INTO consultation_requests (practice_id, name, email, dedupe_digest, received_at)
		 VALUES ($1, 'Dana', 'x@example.com', repeat('a', 64), now())`, e.practiceID); err == nil {
		t.Error("app_runtime inserted a request, want only consultation_request_receive() to write one")
	}
	_ = tx.Rollback()

	if _, err := e.db.App.ExecContext(t.Context(), `INSERT INTO consultation_request_outbox (request_id, staff_id, next_attempt_at, created_at)
		SELECT id, $1, now(), now() FROM consultation_requests`, e.owner.ID); err == nil {
		t.Error("app_runtime inserted an outbox row, want only consultation_request_receive() to queue one")
	}
}

func TestARequestIsVisibleOnlyToItsOwnPractice(t *testing.T) {
	e := newEnv(t)
	requireRedirect(t, e.postForm(slug, valid()), sentURL)
	other := testdb.SeedPractice(t, e.db, "Elsewhere")

	read := func(practiceID string) int {
		tx := e.db.BeginAs(t, testdb.Practice(practiceID))
		defer func() { _ = tx.Rollback() }()
		return testdb.Scalar[int](t, tx, `SELECT count(*) FROM consultation_requests`)
	}
	if read(e.practiceID) != 1 || read(other) != 0 {
		t.Errorf("the Practice sees %d and another sees %d, want 1 and 0", read(e.practiceID), read(other))
	}
	testdb.RequireFailsClosed(t, e.db, "consultation_requests")
}

func TestNothingATypedValueIsEverLogged(t *testing.T) {
	e := newEnv(t)
	logged := captureLog(t)

	v := url.Values{
		"name":    {typedValue},
		fEmail:    {"sentinelemail@example.com"},
		"phone":   {"+1 585 555 0198"},
		"message": {"SENTINELMESSAGE"},
	}
	e.postForm(slug, v)
	e.postForm(slug, v, from("10.50.0.1"))
	e.postJSON(slug, jsonBody(v), from("10.50.0.2"))
	e.postJSON("no-such-doulas", jsonBody(v), from("10.50.0.3"))
	bad := url.Values{fName: {typedValue}, fEmail: {"SENTINELNOTANEMAIL"}}
	e.postForm(slug, bad, from("10.50.0.4"))
	trapped := url.Values{fName: {typedValue}, "website": {"SENTINELTRAP"}}
	e.postForm(slug, trapped, from("10.50.0.5"))
	for range 6 {
		e.postForm(slug, v, from("10.50.0.6"))
	}

	if out := logged(); strings.Contains(strings.ToUpper(out), "SENTINEL") || strings.Contains(out, "555 0198") || strings.Contains(out, "5855550198") {
		t.Errorf("the log holds a typed value:\n%s", out)
	}
}

func TestACheckViolationOrADeadDatabaseIsAnAnswerAndNeverALoggedValue(t *testing.T) {
	logged := captureLog(t)
	dead, err := sql.Open("pgx", "postgres://nobody@127.0.0.1:1/none?connect_timeout=1")
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { _ = dead.Close() })
	handler := consultationrequest.Handler(dead)
	body := url.Values{fName: {typedValue}, fEmail: {"sentinel@example.com"}}.Encode()

	send := func(contentType, payload string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", strings.NewReader(payload))
		req.SetPathValue("slug", slug)
		req.Header.Set("Content-Type", contentType)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec
	}

	rec := send("application/x-www-form-urlencoded", body)
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != tryLaterURL {
		t.Errorf("form: %d %q, want 303 to the try-later page", rec.Code, rec.Header().Get("Location"))
	}
	rec = send("application/json", `{"name":"SENTINELNAME","email":"sentinel@example.com"}`)
	if rec.Code != http.StatusInternalServerError {
		t.Errorf("JSON: %d, want 500", rec.Code)
	}
	if out := logged(); !strings.Contains(out, "not stored") || strings.Contains(strings.ToUpper(out), "SENTINEL") {
		t.Errorf("log = %q, want a line that says it was not stored and holds no typed value", out)
	}
}

func TestTheDefinerFunctionAnswersWhatBecameOfARequest(t *testing.T) {
	e := newEnv(t)
	call := func(slugValue string) string {
		return testdb.Scalar[string](t, e.db.App,
			`SELECT consultation_request_receive($1, 'Dana', 'dana@example.com', NULL, NULL, $2)`, slugValue, opened)
	}
	if got := call(slug); got != "stored" {
		t.Errorf("first = %q, want stored", got)
	}
	if got := call(slug); got != "duplicate" {
		t.Errorf("second = %q, want duplicate", got)
	}
	if got := call("elsewhere"); got != "closed" {
		t.Errorf("unknown slug = %q, want closed", got)
	}
}

func TestEveryStateHoldsOnlyWhatItsShapeAllows(t *testing.T) {
	e := newEnv(t)
	refused := map[string]testdb.Write{
		"waiting without a name":        {Query: `INSERT INTO consultation_requests (practice_id, email, dedupe_digest, received_at) VALUES ($1, 'a@example.com', repeat('a', 64), now())`, Args: []any{e.practiceID}},
		"waiting without a digest":      {Query: `INSERT INTO consultation_requests (practice_id, name, email, received_at) VALUES ($1, 'A', 'a@example.com', now())`, Args: []any{e.practiceID}},
		"waiting already decided":       {Query: `INSERT INTO consultation_requests (practice_id, name, email, dedupe_digest, received_at, decided_at) VALUES ($1, 'A', 'a@example.com', repeat('a', 64), now(), now())`, Args: []any{e.practiceID}},
		"added without a client":        {Query: `INSERT INTO consultation_requests (practice_id, received_at, state, decided_at, decided_by_staff_id) VALUES ($1, now(), 'added', now(), $2)`, Args: []any{e.practiceID, e.owner.ID}},
		"dismissed without a reason":    {Query: `INSERT INTO consultation_requests (practice_id, received_at, state, decided_at, decided_by_staff_id, details_removed_at) VALUES ($1, now(), 'dismissed', now(), $2, now())`, Args: []any{e.practiceID, e.owner.ID}},
		"dismissed keeping the message": {Query: `INSERT INTO consultation_requests (practice_id, received_at, state, decided_at, decided_by_staff_id, dismissal_reason, details_removed_at, message) VALUES ($1, now(), 'dismissed', now(), $2, 'duplicate', now(), 'hello')`, Args: []any{e.practiceID, e.owner.ID}},
		"expired by a person":           {Query: `INSERT INTO consultation_requests (practice_id, received_at, state, decided_at, decided_by_staff_id, details_removed_at) VALUES ($1, now(), 'expired', now(), $2, now())`, Args: []any{e.practiceID, e.owner.ID}},
	}
	testdb.RequireRefused(t, e.db, "consultation_requests_state_shape", refused)

	clientID := testdb.Scalar[string](t, e.db.Admin, `INSERT INTO clients (practice_id, given_name, email) VALUES ($1, 'Dana', 'dana@example.com') RETURNING id`, e.practiceID)
	testdb.RequireAccepted(t, e.db, map[string]testdb.Write{
		"added keeping the message": {Query: `INSERT INTO consultation_requests (practice_id, received_at, state, decided_at, decided_by_staff_id, client_id, message) VALUES ($1, now(), 'added', now(), $2, $3, 'hello')`, Args: []any{e.practiceID, e.owner.ID, clientID}},
		"dismissed":                 {Query: `INSERT INTO consultation_requests (practice_id, received_at, state, decided_at, decided_by_staff_id, dismissal_reason, details_removed_at) VALUES ($1, now(), 'dismissed', now(), $2, 'not_a_real_request', now())`, Args: []any{e.practiceID, e.owner.ID}},
		"expired":                   {Query: `INSERT INTO consultation_requests (practice_id, received_at, state, decided_at, details_removed_at) VALUES ($1, now(), 'expired', now(), now())`, Args: []any{e.practiceID}},
	})
}

func fixtureStaffElsewhere(t *testing.T, e *env) string {
	t.Helper()
	uid := "elsewhere-owner"
	testdb.SeedStaffAtNewPractice(t, e.db, uid, []string{"owner"}, "employee")
	return authntest.SeedSession(t, e.db.App, uid)
}
