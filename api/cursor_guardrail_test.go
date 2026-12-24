package main

import (
	"reflect"
	"strings"
	"testing"
)

const (
	holdsAct      = "when the act was recorded and its id"
	holdsVisitDay = "the instant of a Visit, a day of care"
)

// cursorInURL is every GET that gives a cursor and takes it back in its
// query string, with what that cursor holds. Each is decoded: its list's own
// test reads a page's cursor and requires what is said here (#4122). A URL is
// written to the request log, so nothing about a person may be in one (#4011).
var cursorInURL = map[string]string{
	"GET /api/practices/{practiceId}/activity":                                     holdsAct,
	"GET /api/practices/{practiceId}/clients/{clientId}/moments":                   holdsAct,
	"GET /api/practices/{practiceId}/clients/{clientId}/activity":                  holdsAct,
	"GET /api/portal/engagements/{engagementId}/activity":                          holdsAct,
	"GET /api/practices/{practiceId}/clients/{clientId}/notes":                     "when the note was written and its id",
	"GET /api/practices/{practiceId}/clients/{clientId}/sealed-reads":              "when the read was recorded and its id",
	"GET /api/practices/{practiceId}/engagements/{engagementId}/handoff-notes":     "when the note was written and its id",
	"GET /api/practices/{practiceId}/staff":                                        "when the Invitation was sent and its id",
	"GET /api/practices/{practiceId}/staff/{staffId}/work-state-history":           "when the change was recorded and its id",
	"GET /api/practices/{practiceId}/staff/{staffId}/membership-history":           "when the change was recorded and its id",
	"GET /api/practices/{practiceId}/offers":                                       "when the Offer was made, runs out or was closed, and its id",
	"GET /api/practices/{practiceId}/engagements/{engagementId}/offers":            "when the Offer was made and its id",
	"GET /api/practices/{practiceId}/offers-waiting":                               "when the first of the work's Offers runs out, and the Engagement's id",
	"GET /api/practices/{practiceId}/no-doula-yet":                                 "when the Doula or the Offer went, or the Engagement began, and the Engagement's id",
	"GET /api/practices/{practiceId}/family-picks-waiting":                         "when the work was first offered for the family to pick from, and the id of that pick",
	"GET /api/practices/{practiceId}/consultation-requests":                        "when the request arrived and its id",
	"GET /api/practices/{practiceId}/engagement-requests":                          "when the request was made and its id",
	"GET /api/practices/{practiceId}/engagements/{engagementId}/messages":          "when the Message was sent and its id",
	"GET /api/portal/engagements/{engagementId}/messages":                          "when the Message was sent and its id",
	"GET /api/practices/{practiceId}/messages/awaiting-reply":                      "when the last Message was sent and the Engagement's id",
	"GET /api/practices/{practiceId}/contracts/void-requests":                      "when the request was made and its id",
	"GET /api/practices/{practiceId}/billing":                                      "when the ledger row was written and its id",
	"GET /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices": "when the Invoice was created and its id",
	"GET /api/portal/engagements/{engagementId}/invoices":                          "when the Invoice was created and its id",
	"GET /api/practices/{practiceId}/billing-setup/enrollment-tasks":               "whether the task is open, when it was first seen and its id",
	"GET /api/practices/{practiceId}/claim-payments":                               "the day a payer paid a deposit and the deposit's trace number, which name no person",
}

// cursorInBody is every GET whose cursor can hold a person's data, with what
// it holds. The GET answers the first page and refuses a cursor
// (pagecursor.RefuseInURL); the POST of the same path under /list takes it.
var cursorInBody = map[string]string{
	"GET /api/practices/{practiceId}/clients":                           "the due date of a birth or the day a pregnancy ended, a Client's name, or the amount a Client owes with the due date",
	"GET /api/practices/{practiceId}/contracts":                         "a Client's name in the client order",
	"GET /api/practices/{practiceId}/visits":                            holdsVisitDay,
	"GET /api/practices/{practiceId}/visits/waiting":                    "a Client's name",
	"GET /api/practices/{practiceId}/engagements/{engagementId}/visits": holdsVisitDay,
	"GET /api/portal/engagements/{engagementId}/visits":                 holdsVisitDay,
	"GET /api/practices/{practiceId}/invoices":                          "by view and order, when the Invoice was created, its amount in cents or the day payment is due, which is the due date of a birth for an Invoice due at week 40",
}

// TestRoutes_EveryCursorSaysWhatItHolds fails for a list that gives a cursor
// and is in neither map: whoever adds one decides here whether its cursor may
// be in a URL.
func TestRoutes_EveryCursorSaysWhatItHolds(t *testing.T) {
	_, gated, writes := routes(testDeps())
	paged := map[string]bool{}
	for _, route := range bffRoutes(gated, writes) {
		for _, body := range route.Responses {
			if givesCursor(body, map[reflect.Type]bool{}) {
				paged[route.Key()] = true
			}
		}
	}
	for key := range paged {
		path, isGet := strings.CutPrefix(key, "GET ")
		if !isGet {
			continue
		}
		_, inURL := cursorInURL[key]
		_, inBody := cursorInBody[key]
		if inURL == inBody {
			t.Errorf("%s gives a cursor: say what it holds in one of cursorInURL and cursorInBody", key)
		}
		if inBody && !paged["POST "+path+"/list"] {
			t.Errorf("%s keeps its cursor out of the URL, and there is no POST %s/list to take it", key, path)
		}
	}
	for _, named := range []map[string]string{cursorInURL, cursorInBody} {
		for key := range named {
			if !paged[key] {
				t.Errorf("%s is named here and gives no cursor", key)
			}
		}
	}
}

func givesCursor(body reflect.Type, seen map[reflect.Type]bool) bool {
	for body.Kind() == reflect.Pointer || body.Kind() == reflect.Slice || body.Kind() == reflect.Map {
		body = body.Elem()
	}
	if body.Kind() != reflect.Struct || seen[body] {
		return false
	}
	seen[body] = true
	for field := range body.Fields() {
		name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
		if name == "nextCursor" || givesCursor(field.Type, seen) {
			return true
		}
	}
	return false
}
