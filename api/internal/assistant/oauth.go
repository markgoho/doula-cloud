package assistant

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/staffauth"
)

// resourceDocument is RFC 9728's: what an assistant is asking to use, and who
// signs a person in to it.
type resourceDocument struct {
	Resource               string   `json:"resource"`
	AuthorizationServers   []string `json:"authorization_servers"`
	BearerMethodsSupported []string `json:"bearer_methods_supported"`
	ResourceName           string   `json:"resource_name"`
}

func (s service) resourceDocument() apierr.Endpoint[resourceDocument] {
	return apierr.Respond(func(w apierr.Reply[resourceDocument], _ *http.Request) {
		w.JSON(http.StatusOK, resourceDocument{
			Resource:               s.origin + mcpPath,
			AuthorizationServers:   []string{s.origin},
			BearerMethodsSupported: []string{"header"},
			ResourceName:           "DoulaCloud",
		})
	})
}

// serverDocument is RFC 8414's: how a person signs in. The client metadata
// document flag and the "none" are what have Claude and ChatGPT name
// themselves by the address in assistants, with no registering first.
type serverDocument struct {
	Issuer                            string   `json:"issuer"`
	AuthorizationEndpoint             string   `json:"authorization_endpoint"`
	TokenEndpoint                     string   `json:"token_endpoint"`
	ResponseTypesSupported            []string `json:"response_types_supported"`
	GrantTypesSupported               []string `json:"grant_types_supported"`
	CodeChallengeMethodsSupported     []string `json:"code_challenge_methods_supported"`
	TokenEndpointAuthMethodsSupported []string `json:"token_endpoint_auth_methods_supported"`
	ClientIDMetadataDocumentSupported bool     `json:"client_id_metadata_document_supported"`
	IssParameterSupported             bool     `json:"authorization_response_iss_parameter_supported"`
}

const (
	grantCode    = "authorization_code"
	grantRefresh = "refresh_token"
)

func (s service) serverDocument() apierr.Endpoint[serverDocument] {
	return apierr.Respond(func(w apierr.Reply[serverDocument], _ *http.Request) {
		w.JSON(http.StatusOK, serverDocument{
			Issuer:                            s.origin,
			AuthorizationEndpoint:             s.origin + authorizePath,
			TokenEndpoint:                     s.origin + exchangePath,
			ResponseTypesSupported:            []string{string(kindCode)},
			GrantTypesSupported:               []string{grantCode, grantRefresh},
			CodeChallengeMethodsSupported:     []string{"S256"},
			TokenEndpointAuthMethodsSupported: []string{"none"},
			ClientIDMetadataDocumentSupported: true,
			IssParameterSupported:             true,
		})
	})
}

// The errors of RFC 6749, 7636 and 8707 this server answers with.
const (
	errInvalidRequest  = "invalid_request"
	errInvalidGrant    = "invalid_grant"
	errInvalidTarget   = "invalid_target"
	errUnsupportedType = "unsupported_response_type"
	errUnsupportedKind = "unsupported_grant_type"
	errAccessDenied    = "access_denied"
)

// challengePattern is an S256 code challenge: 32 bytes in unpadded base64url.
var challengePattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

// maxState bounds the assistant's own value that is carried through the page
// and back.
const maxState = 2048

const (
	msgUnknownAssistant = "DoulaCloud can't connect to this assistant. It connects to Claude and ChatGPT."
	msgBadAuthorize     = "This link to connect an assistant is not complete. Start again from the assistant."
)

// authorize checks what an assistant asks for and sends the browser on to the
// app's page, which signs the person in and asks them. A request that names no
// assistant on the list, or another address to answer, is refused here and
// sent nowhere.
func (s service) authorize() apierr.Endpoint[apierr.NoBody] {
	return apierr.Respond(func(w apierr.Reply[apierr.NoBody], r *http.Request) {
		asked := r.URL.Query()
		k, ok := byClientID(asked.Get("client_id"))
		if !ok || asked.Get("redirect_uri") != k.redirectURI {
			apierr.WriteError(w, msgUnknownAssistant, http.StatusBadRequest)
			return
		}
		state := asked.Get("state")
		if len(state) > maxState {
			apierr.WriteError(w, msgBadAuthorize, http.StatusBadRequest)
			return
		}
		challenge := asked.Get("code_challenge")
		refusal := ""
		switch {
		case asked.Get("response_type") != "code":
			refusal = errUnsupportedType
		case asked.Get("code_challenge_method") != "S256" || !challengePattern.MatchString(challenge):
			refusal = errInvalidRequest
		case !s.isThisResource(asked.Get("resource")):
			refusal = errInvalidTarget
		}
		if refusal != "" {
			http.Redirect(w, r, s.answer(k, state, url.Values{"error": {refusal}}), http.StatusFound)
			return
		}
		page := url.Values{"assistant": {string(k.id)}, "challenge": {challenge}, "state": {state}}
		http.Redirect(w, r, s.origin+"/connect-assistant?"+page.Encode(), http.StatusFound)
	})
}

// isThisResource accepts the one address a token is for, and an assistant that
// names none.
func (s service) isThisResource(resource string) bool {
	return resource == "" || resource == s.origin+mcpPath
}

// decline takes the person back to the assistant with a no.
func (s service) decline() apierr.Endpoint[apierr.NoBody] {
	return apierr.Respond(func(w apierr.Reply[apierr.NoBody], r *http.Request) {
		asked := r.URL.Query()
		k, ok := byID(ID(asked.Get("assistant")))
		if !ok || len(asked.Get("state")) > maxState {
			apierr.WriteError(w, msgBadAuthorize, http.StatusBadRequest)
			return
		}
		http.Redirect(w, r, s.answer(k, asked.Get("state"), url.Values{"error": {errAccessDenied}}), http.StatusFound)
	})
}

// tokens is a grant that was answered.
type tokens struct {
	AccessToken  string `json:"access_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int    `json:"expires_in"`
	RefreshToken string `json:"refresh_token"`
}

// oauthError is a refusal in the shape RFC 6749 gives it, which an assistant
// reads in place of docs/api-design.md's.
type oauthError struct {
	Error string `json:"error"`
}

func refuseGrant(code string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		answerGrant(w, http.StatusBadRequest, oauthError{Error: code})
	}
}

func answerGrant(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.MarshalWrite(w, body)
}

// maxGrantBody is more than any grant needs.
const maxGrantBody = 16 << 10

// exchange turns a code, or a refresh token, into an hour's access.
func (s service) exchange() apierr.Endpoint[tokens] {
	fromForm := func(field string) func(*http.Request) string {
		return func(r *http.Request) string { return r.PostForm.Get(field) }
	}
	code := s.behind(fromForm("code"), refuseGrant(errInvalidGrant), grant(redeemCode))
	refresh := s.behind(fromForm(grantRefresh), refuseGrant(errInvalidGrant), grant(redeemRefresh))

	return apierr.Bind[tokens](ratelimit.Wrap(s.db, "assistant_token", exchangeRules)(http.HandlerFunc(
		func(w http.ResponseWriter, r *http.Request) {
			r.Body = http.MaxBytesReader(w, r.Body, maxGrantBody)
			if err := r.ParseForm(); err != nil {
				refuseGrant(errInvalidRequest)(w, r)
				return
			}
			if !s.isThisResource(r.PostForm.Get("resource")) {
				refuseGrant(errInvalidTarget)(w, r)
				return
			}
			switch r.PostForm.Get("grant_type") {
			case grantCode:
				code.ServeHTTP(w, r)
			case grantRefresh:
				refresh.ServeHTTP(w, r)
			default:
				refuseGrant(errUnsupportedKind)(w, r)
			}
		})))
}

// grant answers with a new pair of tokens when redeem says the one presented
// is good.
func grant(redeem func(r *http.Request, tx *sql.Tx, k known, token presented) (good, endIt bool, err error)) served {
	return func(w http.ResponseWriter, r *http.Request, c staffauth.Call, conn connection, token presented) bool {
		k, _ := byID(conn.assistant)
		if r.PostForm.Get("client_id") != k.clientID {
			return false
		}
		good, endIt, err := redeem(r, c.Tx, k, token)
		if err == nil && endIt {
			err = end(r.Context(), c.Tx, conn.id)
		}
		var pair tokens
		if err == nil && good {
			pair, err = issuePair(r.Context(), c.Tx, conn.id)
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return true
		}
		if good {
			answerGrant(w, http.StatusOK, pair)
		}
		return good
	}
}

// redeemCode spends a code once. One that turns up again was read by someone
// else on its way, so the connection it made ends.
func redeemCode(r *http.Request, tx *sql.Tx, k known, token presented) (good, endIt bool, err error) {
	sum := sha256.Sum256([]byte(r.PostForm.Get("code_verifier")))
	proof := base64.RawURLEncoding.EncodeToString(sum[:])
	if !token.isLive(kindCode, clock.Now(r.Context())) || r.PostForm.Get("redirect_uri") != k.redirectURI ||
		subtle.ConstantTimeCompare([]byte(proof), []byte(token.challenge.String)) != 1 {
		return false, false, nil
	}
	first, err := spend(r.Context(), tx, token)
	return first, !first, err
}

// redeemRefresh replaces a refresh token. One replaced longer ago than
// refreshGrace is in someone else's hands, so the connection ends.
func redeemRefresh(r *http.Request, tx *sql.Tx, _ known, token presented) (good, endIt bool, err error) {
	now := clock.Now(r.Context())
	if !token.isLive(kindRefresh, now) {
		return false, false, nil
	}
	if token.spentAt.Valid && now.Sub(token.spentAt.Time) > refreshGrace {
		return false, true, nil
	}
	_, err = spend(r.Context(), tx, token)
	return true, false, err
}

func issuePair(ctx context.Context, tx *sql.Tx, connectionID string) (tokens, error) {
	if _, err := tx.ExecContext(ctx, `DELETE FROM assistant_tokens WHERE connection_id = $1 AND expires_at <= $2`, connectionID, clock.Now(ctx)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return tokens{}, fmt.Errorf("assistant: sweep expired tokens: %w", err)
	}
	access, err := issue(ctx, tx, connectionID, kindAccess, "", accessLife)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return tokens{}, err
	}
	refresh, err := issue(ctx, tx, connectionID, kindRefresh, "", refreshLife)
	return tokens{AccessToken: access, TokenType: "Bearer", ExpiresIn: int(accessLife / time.Second), RefreshToken: refresh}, err
}

// bearer is the token in the Authorization header, empty without one.
func bearer(r *http.Request) string {
	token, _ := authn.BearerToken(r)
	return token
}
