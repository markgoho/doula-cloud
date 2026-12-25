package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/opsapi"
)

const (
	touchChallengesPath    = "/api/session/passkey-challenges"
	touchSignInPath        = "/api/session/passkey"
	touchStepUpPath        = "/api/session/step-up/passkey"
	passkeysPath           = "/api/passkeys"
	newTouchChallengesPath = "/api/passkeys/challenges"
	keptIn                 = "Google Password Manager"

	// The lengths the hand-written CBOR states.
	passkeyIDLen    = 16
	attestedDataLen = 37 + 16 + 2 + passkeyIDLen + 77

	flagPresent  byte = 0x01
	flagVerified byte = 0x04
	flagSynced   byte = 0x08 | 0x10
	flagAttested byte = 0x40
	verified          = flagPresent | flagVerified | flagSynced
)

// testPasskey is an authenticator holding one ES256 key, enough of one to
// answer the BFF as a browser does.
type testPasskey struct {
	t      *testing.T
	id     []byte
	key    *ecdsa.PrivateKey
	handle []byte
	origin string
	flags  byte
	aaguid uuid.UUID
	count  uint32
}

func newTestPasskey(t *testing.T) *testPasskey {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("make a key: %v", err)
	}
	id := make([]byte, passkeyIDLen)
	_, _ = rand.Read(id)
	return &testPasskey{t: t, id: id, key: key, origin: testOrigin, flags: verified, aaguid: uuid.MustParse("ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4")}
}

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

// passkeyOptions are the members of either kind of options a test reads.
type passkeyOptions struct {
	Challenge        string `json:"challenge"`
	UserVerification string `json:"userVerification"`
	User             struct {
		ID string `json:"id"`
	} `json:"user"`
	ExcludeCredentials []struct {
		ID string `json:"id"`
	} `json:"excludeCredentials"`
}

func optionsOf(t *testing.T, c opsapi.PasskeyChallenge) passkeyOptions {
	t.Helper()
	var o passkeyOptions
	if err := json.Unmarshal(c.Options, &o); err != nil {
		t.Fatalf("options %s: %v", c.Options, err)
	}
	return o
}

func (p *testPasskey) clientData(kind, challenge string) []byte {
	p.t.Helper()
	raw, err := json.Marshal(map[string]any{"type": kind, "challenge": challenge, "origin": p.origin, "crossOrigin": false})
	if err != nil {
		p.t.Fatalf("encode client data: %v", err)
	}
	return raw
}

func (p *testPasskey) authData(flags byte) []byte {
	host := sha256.Sum256([]byte("localhost"))
	return binary.BigEndian.AppendUint32(append(host[:], flags), p.count)
}

func (p *testPasskey) credential(response map[string]string) map[string]any {
	return map[string]any{
		"id": b64(p.id), "rawId": b64(p.id), "type": "public-key",
		"clientExtensionResults": map[string]any{}, "response": response,
	}
}

// create answers a registration challenge, its CBOR written by hand.
func (p *testPasskey) create(o passkeyOptions) map[string]any {
	p.t.Helper()
	handle, err := base64.RawURLEncoding.DecodeString(o.User.ID)
	if err != nil {
		p.t.Fatalf("user handle: %v", err)
	}
	p.handle = handle
	point, err := p.key.PublicKey.Bytes() // 0x04, then X and Y at 32 bytes each
	if err != nil {
		p.t.Fatalf("public key: %v", err)
	}
	cose := slices.Concat([]byte{0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 32}, point[1:33], []byte{0x22, 0x58, 32}, point[33:])
	data := slices.Concat(p.authData(p.flags|flagAttested), p.aaguid[:], []byte{0, passkeyIDLen}, p.id, cose)
	object := slices.Concat([]byte{0xa3}, []byte("\x63fmt\x64none\x67attStmt\xa0\x68authData\x58"), []byte{attestedDataLen}, data)
	return p.credential(map[string]string{
		"clientDataJSON": b64(p.clientData("webauthn.create", o.Challenge)), "attestationObject": b64(object),
	})
}

// get answers a sign-in or step-up challenge.
func (p *testPasskey) get(o passkeyOptions) map[string]any {
	p.t.Helper()
	client, data := p.clientData("webauthn.get", o.Challenge), p.authData(p.flags)
	clientHash := sha256.Sum256(client)
	digest := sha256.Sum256(append(slices.Clone(data), clientHash[:]...))
	signature, err := ecdsa.SignASN1(rand.Reader, p.key, digest[:])
	if err != nil {
		p.t.Fatalf("sign: %v", err)
	}
	return p.credential(map[string]string{
		"clientDataJSON": b64(client), "authenticatorData": b64(data), "signature": b64(signature), "userHandle": b64(p.handle),
	})
}

func (s *opsStack) challenge() opsapi.PasskeyChallenge {
	s.t.Helper()
	return bodyOf[opsapi.PasskeyChallenge](s.t, s.send(http.MethodPost, touchChallengesPath, "", http.Header{}, nil))
}

func (s *opsStack) answerWith(path, cookie string, p *testPasskey) *httptest.ResponseRecorder {
	s.t.Helper()
	c := s.challenge()
	return s.send(http.MethodPost, path, cookie, http.Header{}, map[string]any{fieldChallengeID: c.ID, fieldCredential: p.get(optionsOf(s.t, c))})
}

func (s *opsStack) newChallenge(cookie string) opsapi.PasskeyChallenge {
	s.t.Helper()
	return bodyOf[opsapi.PasskeyChallenge](s.t, s.send(http.MethodPost, newTouchChallengesPath, cookie, http.Header{}, nil))
}

func (s *opsStack) addPasskey(cookie, key string, p *testPasskey) *httptest.ResponseRecorder {
	s.t.Helper()
	c := s.newChallenge(cookie)
	return s.postKeyed(passkeysPath, cookie, key, map[string]any{
		fieldChallengeID: c.ID, fieldCredential: p.create(optionsOf(s.t, c)),
	})
}

// withPasskey is an operator who has added one passkey.
func (s *opsStack) withPasskey() *testPasskey {
	s.t.Helper()
	p := newTestPasskey(s.t)
	bodyOf[opsapi.PasskeyList](s.t, s.addPasskey(s.steppedUpCookie(), "add-first", p))
	return p
}

func requireStatus(t *testing.T, w *httptest.ResponseRecorder, status int, message string) {
	t.Helper()
	if w.Code != status {
		t.Fatalf("status = %d, want %d; body %s", w.Code, status, w.Body)
	}
	if message != "" && decodeError(t, w).Message != message {
		t.Errorf("message = %q, want %q", decodeError(t, w).Message, message)
	}
}

func TestPasskeyAdd_SavesItAndRecordsTheAct(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.steppedUpCookie()

	list := bodyOf[opsapi.PasskeyList](t, s.addPasskey(cookie, "add", newTestPasskey(t)))

	if len(list.Passkeys) != 1 || list.Passkeys[0].Name != keptIn || !list.Passkeys[0].AddedAt.Equal(opsStart) || list.Passkeys[0].LastUsedAt != nil {
		t.Errorf("passkeys = %+v", list.Passkeys)
	}
	s.requireAct("passkey_added", wantAct{steppedUp: opsStart, at: opsStart, details: `{"name": "Google Password Manager", "requestKey": "add"}`})
	if s.stepUpAt(cookie) != nil {
		t.Error("the step-up was not spent")
	}
}

func TestPasskeyAdd_TheChallengeAsksForAVerifiedPersonAndNamesThePasskeysHeld(t *testing.T) {
	s := newOpsStack(t, false)
	p := s.withPasskey()

	o := optionsOf(t, s.newChallenge(s.steppedUpCookie()))

	if len(o.ExcludeCredentials) != 1 || o.ExcludeCredentials[0].ID != b64(p.id) {
		t.Errorf("excludeCredentials = %+v, want the passkey held", o.ExcludeCredentials)
	}
	if got := optionsOf(t, s.challenge()).UserVerification; got != "required" {
		t.Errorf("userVerification = %q, want required", got)
	}
}

func TestPasskeyAdd_NeedsAStepUp(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.signedInCookie()
	for _, w := range []*httptest.ResponseRecorder{
		s.send(http.MethodPost, newTouchChallengesPath, cookie, http.Header{}, nil),
		s.postKeyed(passkeysPath, cookie, "add", map[string]any{}),
		s.postKeyed(passkeysPath+"/x/removal", cookie, "remove", map[string]any{}),
	} {
		assertStepUpRequired(t, w)
	}
}

func TestPasskeyAdd_ARepeatOfTheSameKeyAddsNothing(t *testing.T) {
	s := newOpsStack(t, false)
	s.withPasskey()

	list := bodyOf[opsapi.PasskeyList](t, s.addPasskey(s.steppedUpCookie(), "add-first", newTestPasskey(t)))

	if len(list.Passkeys) != 1 || list.Passkeys[0].Name != keptIn {
		t.Errorf("passkeys = %+v, want the first alone", list.Passkeys)
	}
}

func TestPasskeyAdd_Refusals(t *testing.T) {
	s := newOpsStack(t, false)
	held := s.withPasskey()
	elsewhere, unverified := newTestPasskey(t), newTestPasskey(t)
	elsewhere.origin = "https://ops-doula.example"
	unverified.flags = flagPresent
	cookie := s.steppedUpCookie()

	requireStatus(t, s.addPasskey(cookie, "c", elsewhere), http.StatusConflict, msgPasskeyNotSaved)
	requireStatus(t, s.addPasskey(cookie, "d", unverified), http.StatusConflict, msgPasskeyNotSaved)
	requireStatus(t, s.addPasskey(cookie, "e", held), http.StatusConflict, msgPasskeyNotSaved)
	for id, credential := range map[string]any{s.newChallenge(cookie).ID: map[string]any{}, nonsense: map[string]any{}} {
		requireStatus(t, s.postKeyed(passkeysPath, cookie, "f", map[string]any{fieldChallengeID: id, fieldCredential: credential}),
			http.StatusConflict, msgPasskeyNotSaved)
	}
	requireStatus(t, s.postKeyed(passkeysPath, cookie, "", map[string]any{}), http.StatusBadRequest, "")
	if n := s.count(`SELECT count(*) FROM operator_passkeys`); n != 1 {
		t.Errorf("passkeys saved = %d, want the first alone", n)
	}
}

func TestPasskeySignIn_MintsASessionAndRecordsWhichPasskey(t *testing.T) {
	s := newOpsStack(t, false)
	p := s.withPasskey()
	s.now = opsStart.Add(time.Hour)

	w := s.answerWith(touchSignInPath, "", p)

	if got := bodyOf[opsapi.SessionView](t, w); got != (opsapi.SessionView{Name: opName, Email: opEmail, HasPasskey: true}) {
		t.Errorf("session = %+v", got)
	}
	i := slices.IndexFunc(w.Result().Cookies(), func(c *http.Cookie) bool { return c.Name == authn.SessionCookieName })
	if i < 0 {
		t.Fatal("no session cookie was set")
	}
	list := bodyOf[opsapi.PasskeyList](t, s.list(passkeysPath, w.Result().Cookies()[i].Value))
	if len(list.Passkeys) != 1 || list.Passkeys[0].LastUsedAt == nil || !list.Passkeys[0].LastUsedAt.Equal(s.now) {
		t.Errorf("passkeys = %+v, want one last used at %s", list.Passkeys, s.now)
	}
	if n := s.count(`SELECT count(*) FROM operator_acts WHERE action = 'sign_in' AND details->>'passkey' = $1 AND created_at = $2`, keptIn, s.now); n != 1 {
		t.Errorf("sign-ins recorded with the passkey = %d, want 1", n)
	}
}

func TestPasskeySignIn_Refusals(t *testing.T) {
	s := newOpsStack(t, false)
	p := s.withPasskey()
	refused := func(name string, w *httptest.ResponseRecorder) {
		t.Helper()
		if w.Code != http.StatusUnauthorized || decodeError(t, w).Message != msgPasskeySignInRefused {
			t.Errorf("%s: %d %s, want 401", name, w.Code, w.Body)
		}
	}
	with := func(change func(*testPasskey)) *testPasskey {
		changed := *p
		change(&changed)
		return &changed
	}

	stranger := newTestPasskey(t)
	refused("a passkey never added", s.answerWith(touchSignInPath, "", stranger))
	refused("another key", s.answerWith(touchSignInPath, "", with(func(p *testPasskey) { p.key = stranger.key })))
	refused("another site", s.answerWith(touchSignInPath, "", with(func(p *testPasskey) { p.origin = "https://ops-doula.example" })))
	refused("no face, fingerprint or PIN", s.answerWith(touchSignInPath, "", with(func(p *testPasskey) { p.flags = flagPresent | flagSynced })))

	c := s.challenge()
	body := map[string]any{fieldChallengeID: c.ID, fieldCredential: p.get(optionsOf(t, c))}
	requireStatus(t, s.send(http.MethodPost, touchSignInPath, "", http.Header{}, body), http.StatusOK, "")
	refused("a spent challenge", s.send(http.MethodPost, touchSignInPath, "", http.Header{}, body))

	c = s.challenge()
	late := map[string]any{fieldChallengeID: c.ID, fieldCredential: p.get(optionsOf(t, c))}
	s.now = s.now.Add(challengeLife)
	refused("an expired challenge", s.send(http.MethodPost, touchSignInPath, "", http.Header{}, late))
	refused("no credential", s.send(http.MethodPost, touchSignInPath, "", http.Header{}, map[string]any{fieldChallengeID: s.challenge().ID, fieldCredential: map[string]any{}}))
	requireStatus(t, s.send(http.MethodPost, touchSignInPath, "", http.Header{}, map[string]any{nonsense: 1}), http.StatusBadRequest, "")
	if n := s.count(`SELECT count(*) FROM operator_passkey_challenges WHERE expires_at <= $1`, s.now); n != 0 {
		t.Errorf("expired challenges left = %d, want none", n)
	}
}

func TestPasskeySignIn_RefusesAKeyWhoseUseCountWentBack(t *testing.T) {
	s := newOpsStack(t, false)
	p := s.withPasskey()
	p.count = 5
	requireStatus(t, s.answerWith(touchSignInPath, "", p), http.StatusOK, "")
	p.count = 4

	requireStatus(t, s.answerWith(touchSignInPath, "", p), http.StatusUnauthorized, msgPasskeySignInRefused)
}

func TestPasskeyStepUp_StampsTheSessionForOneAct(t *testing.T) {
	s := newOpsStack(t, false)
	p := s.withPasskey()
	cookie := s.signedInCookie()
	s.now = opsStart.Add(20 * time.Minute)

	requireStatus(t, s.answerWith(touchStepUpPath, cookie, p), http.StatusNoContent, "")

	if at := s.stepUpAt(cookie); at == nil || !at.Equal(s.now) {
		t.Errorf("step_up_at = %v, want %s", at, s.now)
	}
	requireStatus(t, s.guarded(cookie), http.StatusOK, "")
	assertStepUpRequired(t, s.guarded(cookie))
}

func TestPasskeyStepUp_ARefusalIsRecordedAndStampsNothing(t *testing.T) {
	s := newOpsStack(t, false)
	p := s.withPasskey()
	cookie := s.signedInCookie()

	requireStatus(t, s.answerWith(touchStepUpPath, cookie, newTestPasskey(t)), http.StatusUnauthorized, msgPasskeyStepUpRefused)
	if n := s.refusals(opsapi.RefusedPasskey); n != 1 {
		t.Errorf("refusals recorded = %d, want 1", n)
	}

	if _, err := s.db.Admin.ExecContext(t.Context(),
		`UPDATE operator_passkeys SET operator_id = (SELECT id FROM operators WHERE identity_uid = $1)`, opUID2); err != nil {
		t.Fatalf("give the passkey to the other operator: %v", err)
	}
	p.handle = s.operatorHandle(opUID2)
	requireStatus(t, s.answerWith(touchStepUpPath, cookie, p), http.StatusUnauthorized, msgPasskeyStepUpRefused)
	if n := s.refusals(opsapi.RefusedOtherOperator); n != 1 {
		t.Errorf("another operator's passkey: refusals recorded = %d, want 1", n)
	}
	if s.stepUpAt(cookie) != nil {
		t.Error("a refused passkey stamped the session")
	}
}

func (s *opsStack) operatorHandle(uid string) []byte {
	s.t.Helper()
	var handle []byte
	if err := s.db.Admin.QueryRowContext(s.t.Context(), `SELECT uuid_send(id) FROM operators WHERE identity_uid = $1`, uid).Scan(&handle); err != nil {
		s.t.Fatalf("read the operator's id: %v", err)
	}
	return handle
}

func TestPasskeyRemove_StopsItWorkingAndRecordsTheAct(t *testing.T) {
	s := newOpsStack(t, false)
	p := s.withPasskey()
	id := bodyOf[opsapi.PasskeyList](t, s.list(passkeysPath, s.signedInCookie())).Passkeys[0].ID

	list := bodyOf[opsapi.PasskeyList](t, s.postKeyed(passkeysPath+"/"+id+"/removal", s.steppedUpCookie(), "remove", map[string]any{}))

	if len(list.Passkeys) != 0 {
		t.Errorf("passkeys = %+v, want none", list.Passkeys)
	}
	s.requireAct("passkey_removed", wantAct{steppedUp: opsStart, at: opsStart, details: `{"name": "Google Password Manager", "requestKey": "remove"}`})
	requireStatus(t, s.answerWith(touchSignInPath, "", p), http.StatusUnauthorized, msgPasskeySignInRefused)
}

func TestPasskeyRemove_RefusesOneTheOperatorDoesNotHold(t *testing.T) {
	s := newOpsStack(t, false)
	cookie := s.steppedUpCookie()

	requireStatus(t, s.postKeyed(passkeysPath+"/nope/removal", cookie, "remove", map[string]any{}), http.StatusNotFound, msgPasskeyNotFound)
	requireStatus(t, s.postKeyed(passkeysPath+"/nope/removal", cookie, "", map[string]any{}), http.StatusBadRequest, "")
}

func TestPasskeys_NeedAnOriginToBelongTo(t *testing.T) {
	db := newOpsDB(t)
	handler, _ := routes(Deps{DB: db.Ops, Now: func() time.Time { return opsStart }, Verifier: tokens})
	s := &opsStack{t: t, db: db, now: opsStart, handler: handler}

	for path, body := range map[string]any{
		touchChallengesPath: nil,
		touchSignInPath:     map[string]any{fieldChallengeID: nonsense, fieldCredential: map[string]any{}},
	} {
		w := s.send(http.MethodPost, path, "", http.Header{}, body)
		if w.Code != http.StatusInternalServerError || decodeError(t, w).Code != apierr.CodeInternal {
			t.Errorf("%s = %d %s, want 500", path, w.Code, w.Body)
		}
	}
}

func TestPasskeyChallenge_IsLimitedByAddress(t *testing.T) {
	s := newOpsStack(t, false)
	for range maxChallengesAnHour {
		s.challenge()
	}

	w := s.send(http.MethodPost, touchChallengesPath, "", http.Header{}, nil)

	requireStatus(t, w, http.StatusTooManyRequests, "")
	if n := s.count(`SELECT count(*) FROM rate_limit_refusals WHERE endpoint = 'ops_passkey_challenge'`); n != 1 {
		t.Errorf("refusals recorded = %d, want 1", n)
	}
}

func TestPasskeyAdd_NamesOneFromAnUnknownMakerPlainly(t *testing.T) {
	s := newOpsStack(t, false)
	p := newTestPasskey(t)
	p.aaguid = uuid.Nil

	list := bodyOf[opsapi.PasskeyList](t, s.addPasskey(s.steppedUpCookie(), "add", p))

	if list.Passkeys[0].Name != "Passkey" {
		t.Errorf("name = %q, want Passkey", list.Passkeys[0].Name)
	}
}
