//go:build nppessmoke

package npiregistry_test

import (
	"testing"

	"doula-cloud/api/internal/npiregistry"
)

// Mayo Clinic's public NPI. Never put a person's or a Practice's here.
const publicNPI = "1922074434"

func TestNPPESSmoke(t *testing.T) {
	entry, err := npiregistry.New(true).Lookup(t.Context(), publicNPI)
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("%+v", entry)
	if entry.Status != npiregistry.Active || entry.Kind != npiregistry.Organization || entry.Name == "" {
		t.Fatal("want an active organization with a name")
	}
}
