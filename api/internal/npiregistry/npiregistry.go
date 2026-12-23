// Package npiregistry asks NPPES, the public NPI registry CMS runs, who an NPI
// belongs to. It sends the NPI and nothing else.
package npiregistry

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Status is what the registry says of an NPI.
type Status string

// The three answers. The registry's own page says of a deactivated NPI that it
// "does not display information about NPIs that are not in service", so one can
// also come back as NotListed.
const (
	Active      Status = "active"
	Deactivated Status = "deactivated"
	NotListed   Status = "not_listed"
)

// Kind is who an NPI was given to, spelled as the registry spells it.
type Kind string

// The two kinds.
const (
	Individual   Kind = "NPI-1"
	Organization Kind = "NPI-2"
)

// Entry is the registry's answer. Kind and the names are empty unless Status is
// Active.
type Entry struct {
	Status Status
	Kind   Kind
	Name   string
	// OtherNames are the entry's other names, such as a "doing business as".
	OtherNames []string
}

// Registry looks an NPI up. An error means the registry gave no usable answer,
// never that it does not list the NPI.
type Registry interface {
	Lookup(ctx context.Context, npi string) (Entry, error)
}

const (
	nppesURL         = "https://npiregistry.cms.hhs.gov/api/"
	apiVersion       = "2.1"
	timeout          = 10 * time.Second
	maxResponseBytes = 1 << 20
)

// New returns the live registry for a deployment whose enrollments are real,
// and nil, which asks nothing, for every other: test enrollments carry NPIs
// that were made up.
func New(isProduction bool) Registry {
	if !isProduction {
		return nil
	}
	return &NPPES{URL: nppesURL, HTTP: &http.Client{Timeout: timeout}}
}

// NPPES is the live registry: its Read API, version 2.1, which takes no key.
type NPPES struct {
	URL  string
	HTTP *http.Client
}

type name struct {
	Organization string `json:"organization_name"`
	First        string `json:"first_name"`
	Last         string `json:"last_name"`
}

func (n name) String() string {
	if n.Organization != "" {
		return n.Organization
	}
	return strings.TrimSpace(n.First + " " + n.Last)
}

type response struct {
	Count   *int `json:"result_count"`
	Results []struct {
		Number string `json:"number"`
		Kind   Kind   `json:"enumeration_type"`
		Basic  struct {
			name   `json:",inline"`
			Status string `json:"status"`
		} `json:"basic"`
		OtherNames []name `json:"other_names"`
	} `json:"results"`
	Errors []struct {
		Description string `json:"description"`
	} `json:"Errors"`
}

// Lookup asks the registry for one NPI.
func (n *NPPES) Lookup(ctx context.Context, npi string) (Entry, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		n.URL+"?"+url.Values{"version": {apiVersion}, "number": {npi}}.Encode(), http.NoBody)
	if err != nil {
		return Entry{}, fmt.Errorf("npiregistry: %w", err)
	}
	resp, err := n.HTTP.Do(req)
	if err != nil {
		// A *url.Error prints the address, which holds the NPI.
		if failed, ok := errors.AsType[*url.Error](err); ok {
			err = failed.Err
		}
		return Entry{}, fmt.Errorf("npiregistry: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return Entry{}, fmt.Errorf("npiregistry: status %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if err != nil {
		// coverage:ignore reason: the connection dropping mid-body, which a local test server cannot stage
		return Entry{}, fmt.Errorf("npiregistry: %w", err)
	}
	var body response
	if err := json.Unmarshal(raw, &body); err != nil {
		return Entry{}, fmt.Errorf("npiregistry: the answer was not the JSON expected: %w", err)
	}
	return body.entry(npi)
}

// entry reads the answer. The registry reports a refused request with a 200
// and a list of errors.
func (r response) entry(npi string) (Entry, error) {
	for _, e := range r.Errors {
		if strings.Contains(strings.ToLower(e.Description), "deactivated") {
			return Entry{Status: Deactivated}, nil
		}
	}
	if len(r.Errors) > 0 {
		return Entry{}, fmt.Errorf("npiregistry: refused: %s", r.Errors[0].Description)
	}
	if r.Count == nil || *r.Count != len(r.Results) {
		return Entry{}, errors.New("npiregistry: the answer has no usable count")
	}
	if len(r.Results) == 0 {
		return Entry{Status: NotListed}, nil
	}
	got := r.Results[0]
	if got.Number != npi {
		return Entry{}, errors.New("npiregistry: the answer is about another NPI")
	}
	switch got.Basic.Status {
	case "A":
		out := Entry{Status: Active, Kind: got.Kind, Name: got.Basic.String()}
		for _, other := range got.OtherNames {
			out.OtherNames = append(out.OtherNames, other.String())
		}
		return out, nil
	case "D":
		return Entry{Status: Deactivated}, nil
	default:
		return Entry{}, errors.New("npiregistry: the entry has a status DoulaCloud does not know")
	}
}

// Fake answers from what a test set and keeps every NPI it was asked for.
type Fake struct {
	Entry Entry
	Err   error
	Asked []string
}

// Lookup answers the Fake's Entry, or its Err.
func (f *Fake) Lookup(_ context.Context, npi string) (Entry, error) {
	f.Asked = append(f.Asked, npi)
	return f.Entry, f.Err
}
