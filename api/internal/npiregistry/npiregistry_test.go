package npiregistry_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"doula-cloud/api/internal/npiregistry"
)

const (
	npi         = "1234567893"
	mayaListed  = "MAYA CHEN"
	maya        = "Maya Chen"
	rootedBirth = "Rooted Birth"
)

func registry(t *testing.T, status int, body string) (*npiregistry.NPPES, *[]string) {
	t.Helper()
	var asked []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = append(asked, r.Method+" "+r.URL.RequestURI())
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	return &npiregistry.NPPES{URL: srv.URL + "/api/", HTTP: srv.Client()}, &asked
}

func TestLookup_ReadsWhatTheRegistrySays(t *testing.T) {
	for name, c := range map[string]struct {
		body string
		want npiregistry.Entry
	}{
		"an organization with another name": {
			`{"result_count":1,"results":[{"number":"1234567893","enumeration_type":"NPI-2","created_epoch":"1","addresses":[],
			  "basic":{"organization_name":"ROOTED BIRTH LLC","status":"A","authorized_official_first_name":"MAYA"},
			  "other_names":[{"organization_name":"ROOTED DOULAS","type":"Doing Business As","code":"3"}]}]}`,
			npiregistry.Entry{Status: npiregistry.Active, Kind: npiregistry.Organization, Name: "ROOTED BIRTH LLC", OtherNames: []string{"ROOTED DOULAS"}},
		},
		"a person": {
			`{"result_count":1,"results":[{"number":"1234567893","enumeration_type":"NPI-1","basic":{"first_name":"MAYA","last_name":"CHEN","status":"A"},"other_names":[]}]}`,
			npiregistry.Entry{Status: npiregistry.Active, Kind: npiregistry.Individual, Name: mayaListed},
		},
		"none":                          {`{"result_count":0,"results":[]}`, npiregistry.Entry{Status: npiregistry.NotListed}},
		"deactivated, as an entry":      {`{"result_count":1,"results":[{"number":"1234567893","basic":{"status":"D"}}]}`, npiregistry.Entry{Status: npiregistry.Deactivated}},
		"deactivated, as a refused ask": {`{"Errors":[{"description":"Deactivated NPI","field":"number","number":"01"}]}`, npiregistry.Entry{Status: npiregistry.Deactivated}},
	} {
		t.Run(name, func(t *testing.T) {
			r, asked := registry(t, http.StatusOK, c.body)

			got, err := r.Lookup(t.Context(), npi)

			if err != nil || !reflect.DeepEqual(got, c.want) {
				t.Fatalf("entry = %+v, %v, want %+v", got, err, c.want)
			}
			if want := []string{"GET /api/?number=1234567893&version=2.1"}; !reflect.DeepEqual(*asked, want) {
				t.Fatalf("asked %v, want the NPI and nothing else", *asked)
			}
		})
	}
}

func TestLookup_AnAnswerItCannotUseIsAnErrorAndNeverNotListed(t *testing.T) {
	for name, c := range map[string]struct {
		status int
		body   string
	}{
		"down":               {http.StatusServiceUnavailable, ``},
		"a web page":         {http.StatusOK, `<!doctype html><title>NPPES NPI Registry</title>`},
		"another refusal":    {http.StatusOK, `{"Errors":[{"description":"NPI must be 10 digits"}]}`},
		"no count":           {http.StatusOK, `{}`},
		"a count of nothing": {http.StatusOK, `{"result_count":1,"results":[]}`},
		"another NPI":        {http.StatusOK, `{"result_count":1,"results":[{"number":"1","basic":{"status":"A"}}]}`},
		"an unknown status":  {http.StatusOK, `{"result_count":1,"results":[{"number":"1234567893","basic":{"status":"P"}}]}`},
	} {
		t.Run(name, func(t *testing.T) {
			r, _ := registry(t, c.status, c.body)

			if got, err := r.Lookup(t.Context(), npi); err == nil {
				t.Fatalf("entry = %+v, want an error", got)
			}
		})
	}
}

func TestLookup_ARequestThatCannotBeMadeIsAnError(t *testing.T) {
	canceled, cancel := context.WithCancel(t.Context())
	cancel()
	r, _ := registry(t, http.StatusOK, ``)
	if _, err := r.Lookup(canceled, npi); err == nil {
		t.Error("a canceled request gave an answer")
	}
	if _, err := (&npiregistry.NPPES{URL: "://"}).Lookup(t.Context(), npi); err == nil {
		t.Error("a URL that is not one gave an answer")
	}
}

func TestNew_AsksTheRegistryOnlyWhereEnrollmentsAreReal(t *testing.T) {
	if npiregistry.New(false) != nil {
		t.Error("test enrollments ask the live registry")
	}
	if _, live := npiregistry.New(true).(*npiregistry.NPPES); !live {
		t.Error("real enrollments do not ask the live registry")
	}
}

func TestFake_AnswersWhatItWasGiven(t *testing.T) {
	f := &npiregistry.Fake{Entry: npiregistry.Entry{Status: npiregistry.NotListed}}

	got, err := f.Lookup(t.Context(), npi)

	if err != nil || got.Status != npiregistry.NotListed || !reflect.DeepEqual(f.Asked, []string{npi}) {
		t.Fatalf("got %+v, %v, asked %v", got, err, f.Asked)
	}
}
