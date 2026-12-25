// Package assistant lets an Owner or an Admin connect their own AI assistant
// to one Practice (#4636, ADR-0086): the OAuth sign-in, the connections a
// Practice holds, and the MCP server a connected assistant asks. Nothing in it
// answers with anything about one Client, and nothing in it saves, sends,
// pays, deletes or gives access.
package assistant

import (
	"database/sql"
	"net/url"
	"time"

	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/staffauth"
)

// ID names one of the assistants that can connect.
type ID string

// The assistants that can connect.
const (
	Claude  ID = "claude"
	ChatGPT ID = "chatgpt"
)

// known is an assistant that can connect. Its maker publishes both addresses,
// the first as its name in OAuth and the second as the only place an answer
// goes back to. They are written here, and nothing fetches or registers one,
// so no other program can call itself Claude on the page that approves it.
type known struct {
	id          ID
	name        string
	clientID    string
	redirectURI string
}

var assistants = []known{
	{Claude, "Claude", "https://claude.ai/oauth/mcp-oauth-client-metadata", "https://claude.ai/api/mcp/auth_callback"},
	{ChatGPT, "ChatGPT", "https://chatgpt.com/oauth/client.json", "https://chatgpt.com/connector_platform_oauth_redirect"},
}

func find(is func(known) bool) (known, bool) {
	for _, k := range assistants {
		if is(k) {
			return k, true
		}
	}
	return known{}, false
}

func byID(id ID) (known, bool) {
	return find(func(k known) bool { return k.id == id })
}

func byClientID(clientID string) (known, bool) {
	return find(func(k known) bool { return k.clientID == clientID })
}

const (
	mcpPath         = "/api/assistant"
	authorizePath   = mcpPath + "/authorize"
	declinePath     = mcpPath + "/decline"
	exchangePath    = mcpPath + "/token"
	resourceDocPath = "/.well-known/oauth-protected-resource"
	serverDocPath   = "/.well-known/oauth-authorization-server"

	practicePath = "/api/practices/{practiceId}/assistants"
)

// service is the package's routes with what they share.
type service struct {
	db *sql.DB
	// origin is the app's own address, which is the issuer an assistant
	// checks and the start of every link.
	origin string
}

// answer is the address that takes params back to the assistant k.
func (s service) answer(k known, state string, params url.Values) string {
	params.Set("iss", s.origin)
	if state != "" {
		params.Set("state", state)
	}
	return k.redirectURI + "?" + params.Encode()
}

// Every person an assistant's maker serves can arrive from the same few
// addresses, so the cap is sized for all of them at once.
var exchangeRules = []ratelimit.Rule{ratelimit.IPRule(3000, time.Hour)}

// Mount registers the package's routes. origin is the app's address.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, db *sql.DB, origin string) {
	s := service{db: db, origin: origin}

	const public = "tells an assistant where to sign in, before anyone has (RFC 9728, RFC 8414); it holds no Practice's data"
	g.OpenGet(resourceDocPath, public, s.resourceDocument())
	g.OpenGet(resourceDocPath+mcpPath, public, s.resourceDocument())
	g.OpenGet(serverDocPath, public, s.serverDocument())
	g.OpenGet(authorizePath, "sends the browser an assistant opened on to the app's own page, which signs the person in; it reads and changes nothing", s.authorize())
	g.OpenGet(declinePath, "sends the browser back to the assistant with a no; it reads and changes nothing", s.decline())
	g.Write("POST "+exchangePath, s.exchange())
	g.Write("POST "+mcpPath, s.server())

	g.Get(practicePath, staffauth.OwnerAndAdmin, s.list())
	ir.ExemptGated("POST "+practicePath,
		"replaces the person's own connection of that assistant, so a repeat ends the first and leaves one",
		false, staffauth.OwnerAndAdmin, s.connect())
	ir.ExemptGated("DELETE "+practicePath+"/{connectionId}",
		"deletes one row; a repeat finds it gone and changes nothing",
		false, staffauth.OwnerAndAdmin, s.disconnect())
	ir.ExemptGated("PUT "+practicePath+"/allowed",
		"sets one switch; a repeat of the same body changes and records nothing",
		false, staffauth.OwnerOnly, s.setAllowed())
}
