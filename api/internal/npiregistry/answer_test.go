package npiregistry_test

import (
	"errors"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/npiregistry"
)

func TestAsk_ComparesTheEntryWithWhoTheNPIShouldBelongTo(t *testing.T) {
	person := npiregistry.Entry{Status: npiregistry.Active, Kind: npiregistry.Individual, Name: mayaListed}
	for name, c := range map[string]struct {
		fake             npiregistry.Fake
		kind             npiregistry.Kind
		names            []string
		want             npiregistry.Answer
		refused, differs bool
	}{
		"as expected":        {npiregistry.Fake{Entry: person}, npiregistry.Individual, []string{rootedBirth, maya}, npiregistry.Answer{Status: npiregistry.Active, Kind: npiregistry.Individual, Name: mayaListed}, false, false},
		"no kind to expect":  {npiregistry.Fake{Entry: person}, "", []string{maya}, npiregistry.Answer{Status: npiregistry.Active, Kind: npiregistry.Individual, Name: mayaListed}, false, false},
		"another name, kind": {npiregistry.Fake{Entry: person}, npiregistry.Organization, []string{rootedBirth}, npiregistry.Answer{Status: npiregistry.Active, Kind: npiregistry.Individual, Name: mayaListed, NameDiffers: true, KindDiffers: true}, false, true},
		"not listed":         {npiregistry.Fake{Entry: npiregistry.Entry{Status: npiregistry.NotListed}}, npiregistry.Individual, nil, npiregistry.Answer{Status: npiregistry.NotListed}, true, false},
		"deactivated":        {npiregistry.Fake{Entry: npiregistry.Entry{Status: npiregistry.Deactivated}}, npiregistry.Individual, nil, npiregistry.Answer{Status: npiregistry.Deactivated}, true, false},
		"no answer":          {npiregistry.Fake{Err: errors.New("down")}, npiregistry.Individual, nil, npiregistry.Answer{Status: npiregistry.Unavailable}, false, false},
	} {
		t.Run(name, func(t *testing.T) {
			got := npiregistry.Ask(t.Context(), &c.fake, npi, c.kind, c.names...)

			if got != c.want || got.IsRefused() != c.refused || got.Differs() != c.differs {
				t.Fatalf("answer = %+v, refused %v, differs %v", got, got.IsRefused(), got.Differs())
			}
		})
	}
}

func TestIsSameEntry(t *testing.T) {
	listed := npiregistry.Answer{Status: npiregistry.Active, Kind: npiregistry.Individual, Name: mayaListed}
	dana := npiregistry.Answer{Status: npiregistry.Active, Kind: npiregistry.Individual, Name: "DANA PRUITT"}
	none := npiregistry.Answer{Status: npiregistry.Unavailable}
	if !listed.IsSameEntry(listed) || listed.IsSameEntry(dana) || none.IsSameEntry(none) {
		t.Fatal("want only two answers that name one entry to be the same")
	}
}

func TestLookup_AFailureDoesNotPrintTheNPI(t *testing.T) {
	r, _ := registry(t, http.StatusOK, ``)
	r.URL = "http://127.0.0.1:1/api/"

	_, err := r.Lookup(t.Context(), npi)

	if err == nil || strings.Contains(err.Error(), npi) {
		t.Fatalf("err = %v, want one without the NPI, which would reach the log", err)
	}
}
