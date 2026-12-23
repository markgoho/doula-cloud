package npiregistry

import (
	"context"
	"log"
	"slices"
	"time"
)

// Unavailable is a registry that gave no answer. A Registry never returns it;
// Ask does.
const Unavailable Status = "unavailable"

// AnswerLasts is how long one answer about an NPI is used before the registry
// is asked again.
const AnswerLasts = 24 * time.Hour

// Answer is the registry's answer about an NPI beside who it should belong to.
// Kind and Name are empty unless Status is Active.
type Answer struct {
	Status      Status
	Kind        Kind
	Name        string
	NameDiffers bool
	KindDiffers bool
}

// Ask looks npi up and compares the entry with the kind it should have, empty
// for not known, and the names its holder goes by.
func Ask(ctx context.Context, registry Registry, npi string, kind Kind, names ...string) Answer {
	entry, err := registry.Lookup(ctx, npi)
	if err != nil {
		log.Printf("npiregistry: no answer: %v", err)
		return Answer{Status: Unavailable}
	}
	if entry.Status != Active {
		return Answer{Status: entry.Status}
	}
	return Answer{
		Status: Active, Kind: entry.Kind, Name: entry.Name,
		NameDiffers: !slices.ContainsFunc(names, entry.IsNamed),
		KindDiffers: kind != "" && entry.Kind != kind,
	}
}

// IsRefused is whether the registry says nobody can bill with the NPI.
func (a Answer) IsRefused() bool { return a.Status == NotListed || a.Status == Deactivated }

// Differs is whether the entry is under another name or of the other kind.
func (a Answer) Differs() bool { return a.NameDiffers || a.KindDiffers }

// IsSameEntry is whether both answers name one entry, so what a person said
// about the first holds for the second.
func (a Answer) IsSameEntry(other Answer) bool {
	return a.Status == Active && other.Status == Active && a.Name == other.Name && a.Kind == other.Kind
}
