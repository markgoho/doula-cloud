package main

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestRoutes_TheClearinghouseWebhookIsReachableWithNoOriginAndRefusesWhatItCannotVerify(t *testing.T) {
	db := testdb.New(t)
	srv := routedServer(t, db)
	ping := []byte(`{"id":"evt_ping","type":"event.ping","resource":{"id":"dst-1","type":"destination"}}`)

	header, err := clearinghouse.SignWebhook(testClearinghouseSecret, "msg_ping", clock.Now(t.Context()), ping)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	reqtest.ExpectStatus(t, http.MethodPost, srv.URL+"/api/clearinghouse/webhook", http.StatusOK,
		reqtest.Header("webhook-id", header.Get("webhook-id")),
		reqtest.Header("webhook-timestamp", header.Get("webhook-timestamp")),
		reqtest.Header("webhook-signature", header.Get("webhook-signature")),
		reqtest.Body("", ping))

	reqtest.ExpectStatus(t, http.MethodPost, srv.URL+"/api/clearinghouse/webhook", http.StatusBadRequest, reqtest.Body("", ping))

	var recorded []string
	for _, a := range testdb.WebhookArrivals(t, db) {
		recorded = append(recorded, a.Route+" "+a.Outcome)
	}
	if want := []string{"stedi dropped", "stedi signature_refused"}; !slices.Equal(recorded, want) {
		t.Fatalf("webhook arrivals = %v, want %v", recorded, want)
	}
}
