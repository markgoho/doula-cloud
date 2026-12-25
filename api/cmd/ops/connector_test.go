package main

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/testdb"
)

const (
	connectorKeyPath     = "/api/connector-key"
	connectorKeysPath    = "/api/connector-keys"
	connectorKeyOffPath  = "/api/connector-key/turn-off"
	connectorPracticeOne = "Harbor Doulas"
	setFlagTool          = "set_flag_for_practice"
	setEveryoneTool      = "set_flag_for_everyone"
	forTestingTool       = "set_practice_for_testing"
	addressTool          = "add_signup_address"
	linkTool             = "link_to_ops_page"
	argFlag              = "flag"
	argPage              = "page"
	argPracticeName      = "practiceName"
	argCursor            = "cursor"
	feedbackTool         = "list_feedback"
	practicesTool        = "list_practices"
	logTool              = "read_operator_log"
	exampleKey           = "example"
	nonsense             = "nonsense"
	testFeedbackRepo     = "acme/feedback"
	testPlatformAccount  = "acct_platform_1"
)

func (s *opsStack) makeKey(cookie, requestKey string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.postKeyed(connectorKeysPath, cookie, requestKey, map[string]any{})
}

func (s *opsStack) madeKey() string {
	s.t.Helper()
	return bodyOf[opsapi.ConnectorKeyMade](s.t, s.makeKey(s.steppedUpCookie(), "make-key")).Token
}

func (s *opsStack) keyView() *opsapi.ConnectorKey {
	s.t.Helper()
	return bodyOf[opsapi.ConnectorKeyView](s.t, s.list(connectorKeyPath, s.signedInCookie())).Key
}

func (s *opsStack) rpc(token, method string, params map[string]any) *httptest.ResponseRecorder {
	s.t.Helper()
	header := http.Header{"Content-Type": {"application/json"}, "Accept": {"application/json, text/event-stream"}}
	if token != "" {
		header.Set("Authorization", "Bearer "+token)
	}
	return s.send(http.MethodPost, connectorPath, "", header,
		map[string]any{"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
}

type toolAnswer struct {
	IsError bool           `json:"isError"`
	Data    jsontext.Value `json:"structuredContent"`
	Content []struct {
		Text string `json:"text"`
	} `json:"content"`
}

func (s *opsStack) tool(token, name string, args map[string]any) toolAnswer {
	s.t.Helper()
	reply := bodyOf[struct {
		Result *toolAnswer    `json:"result"`
		Error  jsontext.Value `json:"error"`
	}](s.t, s.rpc(token, "tools/call", map[string]any{"name": name, "arguments": args}))
	if reply.Result == nil {
		s.t.Fatalf("%s: %s", name, reply.Error)
	}
	return *reply.Result
}

func answered[T any](s *opsStack, token, name string, args map[string]any) T {
	s.t.Helper()
	a := s.tool(token, name, args)
	if a.IsError {
		s.t.Fatalf("%s refused: %+v", name, a.Content)
	}
	var v T
	if err := json.Unmarshal(a.Data, &v); err != nil {
		s.t.Fatalf("%s answered %s: %v", name, a.Data, err)
	}
	return v
}

func (s *opsStack) requireToolRefusal(token, name string, args map[string]any, want string) {
	s.t.Helper()
	a := s.tool(token, name, args)
	if !a.IsError || len(a.Content) != 1 || a.Content[0].Text != want {
		s.t.Errorf("%s %v = %+v, want a refusal saying %q", name, args, a, want)
	}
}

func TestConnectorKey_IsMadeOnceWithAFreshCodeAndReplacesTheOneBefore(t *testing.T) {
	s := newOpsStack(t, false)
	if key := s.keyView(); key != nil {
		t.Fatalf("key = %+v, want none yet", key)
	}
	requireStepUpRefusal(t, s.makeKey(s.signedInCookie(), "k-0"))

	cookie := s.steppedUpCookie()
	first := bodyOf[opsapi.ConnectorKeyMade](t, s.makeKey(cookie, "k-1"))

	if want := s.now.Add(connectorKeyLife); !first.ExpiresAt.Equal(want) {
		t.Errorf("expires = %s, want %s", first.ExpiresAt, want)
	}
	if want := testOrigin + connectorPath; first.Address != want {
		t.Errorf("address = %s, want %s", first.Address, want)
	}
	s.requireAct("connector_key_made", wantAct{steppedUp: s.now, at: s.now})
	if n := s.count(`SELECT count(*) FROM operator_connector_keys k WHERE k::text LIKE '%' || $1 || '%'`, first.Token); n != 0 {
		t.Error("the key itself is in the database")
	}
	key := s.keyView()
	if key == nil || !key.MadeAt.Equal(s.now) || key.LastUsedAt != nil || key.Expired {
		t.Errorf("key = %+v, want one made now, not used and not expired", key)
	}
	if s.stepUp(cookie, "fresh-totp-token").Code != http.StatusNoContent {
		t.Fatal("step up again")
	}
	requireConflict(t, s.makeKey(cookie, "k-1"), msgConnectorKeyShownOnce)

	second := bodyOf[opsapi.ConnectorKeyMade](t, s.makeKey(cookie, "k-2"))

	if w := s.rpc(first.Token, "tools/list", nil); w.Code != http.StatusUnauthorized {
		t.Errorf("the replaced key = %d, want 401", w.Code)
	}
	if w := s.rpc(second.Token, "tools/list", nil); w.Code != http.StatusOK {
		t.Errorf("the new key = %d, want 200; body %s", w.Code, w.Body)
	}
}

func requireStepUpRefusal(t *testing.T, w *httptest.ResponseRecorder) {
	t.Helper()
	if w.Code != http.StatusForbidden || decodeError(t, w).Code != apierr.CodeSecondFactorRequired {
		t.Fatalf("status = %d body %s, want 403 asking for a fresh code", w.Code, w.Body)
	}
}

func TestConnectorKey_RefusesFieldsAndAMissingRequestKey(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.steppedUpCookie()
	for _, path := range []string{connectorKeysPath, connectorKeyOffPath} {
		for requestKey, body := range map[string]any{"": map[string]any{}, "k-1": map[string]any{"operatorId": "x"}} {
			if w := s.postKeyed(path, cookie, requestKey, body); w.Code != http.StatusBadRequest {
				t.Errorf("%s with key %q and %v = %d, want 400", path, requestKey, body, w.Code)
			}
		}
	}
}

func TestConnectorKey_TurnedOffWithoutACodeStopsAtOnce(t *testing.T) {
	s := newOpsStack(t, false)
	token := s.madeKey()
	cookie := s.signedInCookie()
	off := func(requestKey string) *httptest.ResponseRecorder {
		return s.postKeyed(connectorKeyOffPath, cookie, requestKey, map[string]any{})
	}

	bodyOf[opsapi.ConnectorKeyView](t, off("off-1"))

	s.requireAct("connector_key_turned_off", wantAct{at: s.now})
	if w := s.rpc(token, "tools/list", nil); w.Code != http.StatusUnauthorized || decodeError(t, w).Message != msgConnectorKeyRefused {
		t.Errorf("a key turned off = %d %s, want 401", w.Code, w.Body)
	}
	if key := s.keyView(); key != nil {
		t.Errorf("key = %+v, want none", key)
	}
	bodyOf[opsapi.ConnectorKeyView](t, off("off-1"))
	requireConflict(t, off("off-2"), msgConnectorKeyNoneOn)
}

func TestConnector_RefusesAnyoneWithoutAKeyThatIsOn(t *testing.T) {
	s := newOpsStack(t, false)
	token := s.madeKey()
	for name, bad := range map[string]string{"none": "", "unknown": "not-a-key", "a session": s.signedInCookie()} {
		if w := s.rpc(bad, "tools/list", nil); w.Code != http.StatusUnauthorized {
			t.Errorf("%s = %d, want 401", name, w.Code)
		}
	}
	if w := s.send(http.MethodPost, connectorPath, s.signedInCookie(), nil, map[string]any{}); w.Code != http.StatusUnauthorized {
		t.Errorf("a session cookie = %d, want 401", w.Code)
	}
	if w := s.list(connectorKeyPath, token); w.Code != http.StatusUnauthorized {
		t.Errorf("the key as a session = %d, want 401", w.Code)
	}

	s.now = s.now.Add(time.Hour)
	if w := s.rpc(token, "tools/list", nil); w.Code != http.StatusOK {
		t.Fatalf("a key that is on = %d; body %s", w.Code, w.Body)
	}
	if key := s.keyView(); key.LastUsedAt == nil || !key.LastUsedAt.Equal(s.now) {
		t.Errorf("last used = %v, want %s", key.LastUsedAt, s.now)
	}
	s.now = s.now.Add(connectorKeyLife)
	if w := s.rpc(token, "tools/list", nil); w.Code != http.StatusUnauthorized {
		t.Errorf("an expired key = %d, want 401", w.Code)
	}
	if key := s.keyView(); !key.Expired {
		t.Error("the key does not read as expired")
	}
}

type listedTool struct {
	Name        string         `json:"name"`
	Meta        map[string]any `json:"_meta"`
	Annotations struct {
		ReadOnly bool `json:"readOnlyHint"`
	} `json:"annotations"`
}

func (s *opsStack) tools(token string) []listedTool {
	s.t.Helper()
	return bodyOf[struct {
		Result struct {
			Tools []listedTool `json:"tools"`
		} `json:"result"`
	}](s.t, s.rpc(token, "tools/list", nil)).Result.Tools
}

var changeTools = []string{setFlagTool, setEveryoneTool, forTestingTool, addressTool}

// Written by hand, as wantRoutes is: a tool is on this list before it exists.
func TestConnector_OffersOnlyTheLookupsAndFourChangesThatAskAPersonFirst(t *testing.T) {
	s := newOpsStack(t, false)
	lookups, changes := []string{}, []string{}
	for _, tool := range s.tools(s.madeKey()) {
		if slices.Contains(changeTools, tool.Name) {
			changes = append(changes, tool.Name)
			if tool.Annotations.ReadOnly || tool.Meta[needsAPerson] != true {
				t.Errorf("%s = %+v, want a change marked to ask a person", tool.Name, tool)
			}
			continue
		}
		if !tool.Annotations.ReadOnly {
			t.Errorf("%s is not marked as a lookup", tool.Name)
		}
		lookups = append(lookups, tool.Name)
	}
	slices.Sort(lookups)
	want := []string{
		linkTool, "list_disputes", "list_dormant_practices", feedbackTool, "list_flags", "list_legal_versions", practicesTool,
		"list_segments", "read_flag", "read_monthly_credits", logTool, "read_sales_by_state", "read_segment", "read_system", "read_unit_cost",
	}
	if !slices.Equal(lookups, want) {
		t.Errorf("lookups = %v, want %v", lookups, want)
	}
	if len(changes) != len(changeTools) {
		t.Errorf("changes = %v, want %v", changes, changeTools)
	}
}

// The acts behind a code that a key may take are a Flag's, for one Practice and for everyone; the rest
// still ask for a code it cannot give, even if a tool called them.
func TestConnector_AKeyCannotTakeAnyOtherActBehindACode(t *testing.T) {
	s := newOpsStack(t, false)
	s.madeKey()
	var op operator
	if err := s.db.Admin.QueryRowContext(t.Context(), `SELECT operator_id, id FROM operator_connector_keys`).Scan(&op.ID, &op.connectorKeyID); err != nil {
		t.Fatal(err)
	}
	for _, variant := range opsapi.ActVariants() {
		tx, err := s.db.Ops.BeginTx(t.Context(), nil)
		if err != nil {
			t.Fatal(err)
		}
		err = spendUnlessReplay(t.Context(), tx, op, variant.Action(), "k-1")
		_ = tx.Rollback()
		isFlag := variant.Action() == opsapi.ActFlagPracticeChanged || variant.Action() == opsapi.ActFlagEveryoneChanged
		if isAllowed := err == nil; isAllowed != isFlag {
			t.Errorf("%s through a key: %v", variant.Action(), err)
		}
	}
}

func TestConnector_TurnsAFlagOnForOnePracticeAndTheLogSaysHow(t *testing.T) {
	s := newFlagStack(t)
	token := s.madeKey()
	args := map[string]any{argFlag: exampleKey, fieldPracticeID: s.practiceID, argPracticeName: flagPracticeName, fieldOn: true}

	view := answered[opsapi.FlagView](s.opsStack, token, setFlagTool, args)

	if len(view.Practices) != 1 || !flag.Enabled(t.Context(), s.db.App, flag.Example, s.practiceID) {
		t.Errorf("flag = %+v, want it on for the Practice", view)
	}
	s.requireAct("flag_practice_changed", wantAct{subjectKind: "practice", subjectID: s.practiceID, at: s.now})
	log := bodyOf[struct {
		Items []struct {
			Action           opsapi.LogAction `json:"action"`
			ThroughConnector bool             `json:"throughConnector"`
		} `json:"items"`
	}](t, s.read("/api/operator-log"))
	for _, row := range log.Items {
		if row.ThroughConnector != (row.Action == opsapi.ActFlagPracticeChanged) {
			t.Errorf("%s through the connector = %t", row.Action, row.ThroughConnector)
		}
	}

	s.requireToolRefusal(token, setFlagTool, args, flagPracticeName+" is already listed on this Flag, so nothing has changed.")
	args[fieldOn] = false
	answered[opsapi.FlagView](s.opsStack, token, setFlagTool, args)
	if flag.Enabled(t.Context(), s.db.App, flag.Example, s.practiceID) {
		t.Error("the Flag is still on")
	}
}

func TestConnector_TurnsAFlagOnAndOffForEveryoneAndTheLogSaysHow(t *testing.T) {
	s := newFlagStack(t)
	token := s.madeKey()
	args := map[string]any{argFlag: exampleKey, fieldOn: true}

	view := answered[opsapi.FlagView](s.opsStack, token, setEveryoneTool, args)

	if !view.OnForEveryone || !flag.Enabled(t.Context(), s.db.App, flag.Example, s.practiceID) {
		t.Errorf("flag = %+v, want it on for everyone", view)
	}
	s.requireAct("flag_everyone_changed", wantAct{at: s.now})
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'flag_everyone_changed' AND connector_key_id IS NOT NULL`); n != 1 {
		t.Errorf("acts through the connector = %d, want 1", n)
	}

	s.requireToolRefusal(token, setEveryoneTool, args, "This Flag is already on for everyone, so nothing has changed.")
	s.requireToolRefusal(token, setEveryoneTool, map[string]any{argFlag: nonsense, fieldOn: true}, msgFlagNotFound)
	args[fieldOn] = false
	answered[opsapi.FlagView](s.opsStack, token, setEveryoneTool, args)
	if flag.Enabled(t.Context(), s.db.App, flag.Example, s.practiceID) {
		t.Error("the Flag is still on")
	}
}

func TestConnector_ChangesNothingForAnUnknownFlagOrAMismatchedName(t *testing.T) {
	s := newFlagStack(t)
	token := s.madeKey()
	for _, c := range []struct{ flag, practice, name, want string }{
		{nonsense, s.practiceID, flagPracticeName, msgFlagNotFound},
		{exampleKey, s.practiceID, "Another Practice", msgConnectorOtherName},
		{exampleKey, unknownSegmentID, flagPracticeName, msgConnectorOtherName},
		{exampleKey, "not-an-id", flagPracticeName, msgConnectorOtherName},
		{exampleKey, s.gonePractice(), "Gone", "Check the change and send it again. No Practice has this ID, or it has been deleted"},
	} {
		s.requireToolRefusal(token, setFlagTool,
			map[string]any{argFlag: c.flag, fieldPracticeID: c.practice, argPracticeName: c.name, fieldOn: true}, c.want)
	}
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'flag_practice_changed'`); n != 0 {
		t.Errorf("acts = %d, want 0", n)
	}
}

func TestConnector_MarksAPracticeForTestingAndTakesTheMarkOff(t *testing.T) {
	s := newForTestingStack(t)
	token := s.madeKey()
	args := map[string]any{fieldPracticeID: s.practiceID, argPracticeName: forTestingPracticeName, fieldForTesting: true}

	answered[opsapi.ForTestingView](s.opsStack, token, forTestingTool, args)

	if !s.marked() {
		t.Error("the Practice is not marked for testing")
	}
	s.requireAct("practice_marked_for_testing", wantAct{subjectKind: "practice", subjectID: s.practiceID, at: s.now})
	s.requireToolRefusal(token, forTestingTool, args, msgAlreadyForTesting)
	args[argPracticeName], args[fieldForTesting] = "Another Practice", false
	s.requireToolRefusal(token, forTestingTool, args, msgConnectorOtherName)
	if !s.marked() {
		t.Error("a mismatched name took the mark off")
	}
	args[argPracticeName] = forTestingPracticeName
	answered[opsapi.ForTestingView](s.opsStack, token, forTestingTool, args)
	if s.marked() {
		t.Error("the Practice is still marked for testing")
	}
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE connector_key_id IS NOT NULL`); n != 2 {
		t.Errorf("acts through the connector = %d, want 2", n)
	}
}

func TestConnector_AddsASignupAddressAndTheLogKeepsItFromClaude(t *testing.T) {
	s := newOpsStack(t, false)
	token := s.madeKey()

	added := answered[opsapi.SignupAddressResult](s, token, addressTool, map[string]any{fieldAddress: " Ana@Example.com ", fieldForTesting: true})

	if added.Address != signupAddress || !added.ForTesting {
		t.Errorf("added = %+v, want %s for testing", added, signupAddress)
	}
	if n := s.count(`SELECT count(*) FROM signup_allowlist WHERE address = $1 AND for_testing`, signupAddress); n != 1 {
		t.Errorf("rows = %d, want 1", n)
	}
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'signup_address_added' AND connector_key_id IS NOT NULL`); n != 1 {
		t.Errorf("acts through the connector = %d, want 1", n)
	}
	if log := string(s.tool(token, logTool, nil).Data); strings.Contains(log, signupAddress) {
		t.Errorf("the log gives the address: %s", log)
	}
	s.requireToolRefusal(token, addressTool, map[string]any{fieldAddress: nonsense, fieldForTesting: false}, msgCorrectAnswers+" "+msgSignupAddressFormat)
}

// Every name, address and word a person gave is seeded, every lookup is
// called, and none may come back.
func TestConnector_NoLookupAnswersWithAPersonsNameAddressOrWords(t *testing.T) {
	stripe := billing.NewFakeStripeClient()
	stripe.PlatformAccount = testPlatformAccount
	s := stackWith(t, Deps{
		Stripe: stripemode.Same[billing.StripeClient](stripe), StripeMode: stripemode.Test, GCPSpend: &fakeSpend{}, StripeFees: &fakeFees{},
		Legal: legalFixture, FeedbackRepo: testFeedbackRepo,
	})
	practiceID := testdb.SeedPractice(t, s.db, connectorPracticeOne)
	owner := testdb.SeedNamedStaffAtPractice(t, s.db, practiceID, "renata-uid", "Renata Alvarez", []string{ownerRole, doulaRole}, "employee")
	clientID := testdb.SeedNamedClient(t, s.db, practiceID, "Nadia Haddad", "nadia@client.example")
	testdb.SeedPortalAccount(t, s.db, "portal-nadia", "portal@client.example")
	testdb.SeedSignupAddress(t, s.db, "waiting@signup.example")
	lot := s.lot(practiceID, "purchase", 5, 3000, opsStart.AddDate(0, -1, 0))
	s.consumeFrom(practiceID, "Camille Boyd", lot, opsStart.AddDate(0, 0, -5))
	s.dispute(practiceID, lot, "dp_1", "open", 3000, opsStart)
	s.exec(`INSERT INTO feedback (id, kind, text, page_url, route_id, app_build, screen_width, browser, portal_account, practice_id, client_id, sent_at)
	        VALUES (gen_random_uuid(), 'not_working', 'The page froze on me.', '/portal/secret-address', '/portal/[clientId]', 'abc1234', 320, 'Safari 18', 'portal-nadia', $1, $2, $3)`,
		practiceID, clientID, opsStart)
	cookie := s.signedInCookie()
	bodyOf[opsapi.StaffLookupResult](t, s.list("/api/staff?email=renata-uid@example.com", cookie))
	for action, details := range map[string]string{
		"refund":                `{"requestedByStaffId": "` + owner + `", "requestedOn": "2026-11-01", "credits": 1, "amountCents": 3000, "taxCents": 0, "requestKey": "r-1"}`,
		"signup_address_added":  `{"address": "logged@signup.example", "forTesting": false, "requestKey": "r-2"}`,
		"founding_grant":        `{"staffCount": 1, "credits": 10, "requestKey": "r-3"}`,
		"second_factor_cleared": `{"requestKey": "r-4"}`,
	} {
		kind, subject := any("practice"), any(practiceID)
		switch action {
		case "second_factor_cleared":
			kind, subject = "staff", owner
		case "signup_address_added":
			kind, subject = nil, nil
		}
		s.exec(`INSERT INTO operator_acts (operator_id, action, subject_kind, subject_id, details, created_at)
		        SELECT id, $1, $2, $3, $4, $5 FROM operators WHERE identity_uid = $6`, action, kind, subject, details, s.now, opUID)
	}
	segment := bodyOf[opsapi.SegmentView](t, s.postKeyed("/api/segments", s.steppedUpCookie(), "seg", map[string]any{fieldName: segmentFounding}))
	token := s.madeKey()
	args := map[string]map[string]any{
		"read_flag":    {argFlag: exampleKey},
		"read_segment": {fieldSegmentID: segment.ID},
		linkTool:       {argPage: "practices"},
	}
	secrets := []string{
		"Renata", "Alvarez", "Nadia", "Haddad", "Camille", "Boyd", "froze", "secret-address", "Safari", "renata-uid",
		"@example.com", "client.example", "signup.example", owner, clientID,
	}

	answers := map[string]string{}
	for _, tool := range s.tools(token) {
		if slices.Contains(changeTools, tool.Name) {
			continue
		}
		a := s.tool(token, tool.Name, args[tool.Name])
		if a.IsError {
			t.Errorf("%s refused: %+v", tool.Name, a.Content)
			continue
		}
		answers[tool.Name] = string(a.Data)
		for _, secret := range secrets {
			if strings.Contains(answers[tool.Name], secret) || strings.Contains(a.Content[0].Text, secret) {
				t.Errorf("%s answers with %q: %s", tool.Name, secret, a.Data)
			}
		}
	}
	// Each lookup that could show a person did have that person's row to show.
	for name, want := range map[string]string{
		practicesTool:   connectorPracticeOne,
		"list_disputes": connectorPracticeOne,
		feedbackTool:    `"screen":"/portal/[clientId]"`,
		"read_system":   `"allowlistTotal":1`,
		logTool:         `"action":"refund"`,
	} {
		if !strings.Contains(answers[name], want) {
			t.Errorf("%s = %s, want %s in it", name, answers[name], want)
		}
	}
	if !strings.Contains(answers[logTool], `"staffCount":1`) {
		t.Errorf("the log leaves out a founding grant's details: %s", answers[logTool])
	}
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'owner_contact_read'`); n != 0 {
		t.Errorf("contact reads = %d, want 0: no contact was shown", n)
	}
}

func TestConnector_ALookupIsRefusedInTheScreensOwnWords(t *testing.T) {
	s := newOpsStack(t, false)
	token := s.madeKey()
	for _, name := range []string{practicesTool, "list_dormant_practices", feedbackTool, logTool} {
		s.requireToolRefusal(token, name, map[string]any{argCursor: nonsense}, msgBadCursor)
	}
	want := decodeError(t, s.list("/api/credits/monthly?month=nonsense", s.signedInCookie()))
	refusal := strings.Join(append([]string{want.Message}, slices.Collect(maps.Values(want.Details))...), " ")
	s.requireToolRefusal(token, "read_monthly_credits", map[string]any{fieldMonth: nonsense}, refusal)
}

func TestConnector_LinksToThePageForAChangeItCannotMake(t *testing.T) {
	s := newOpsStack(t, false)
	token := s.madeKey()

	link := answered[opsLink](s, token, linkTool, map[string]any{argPage: "refund", fieldPracticeID: "p 1"})

	if want := testOrigin + "/practices/p%201/refund"; link.URL != want {
		t.Errorf("link = %s, want %s", link.URL, want)
	}
	s.requireToolRefusal(token, linkTool, map[string]any{argPage: "payroll"}, "There is no ops page with this name.")
	s.requireToolRefusal(token, linkTool, map[string]any{argPage: "segment"}, "This page also needs segmentId.")
}

func TestConnectorLinks_EachIsAPageOpsHas(t *testing.T) {
	root := "../../../ops/src/routes"
	pages := []string{}
	err := filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err == nil && d.Name() == "+page.svelte" {
			dir, _ := filepath.Rel(root, filepath.Dir(path))
			pages = append(pages, regexp.MustCompile(`/\([^)]*\)`).ReplaceAllString("/"+dir, ""))
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	holes := strings.NewReplacer("{flag}", "[flagKey]", "{segment}", "[segmentId]", "{practice}", "[practiceId]")
	for name, page := range opsPages {
		if !slices.Contains(pages, holes.Replace(page)) {
			t.Errorf("%s = %s, which is not a page in ops", name, page)
		}
	}
}
