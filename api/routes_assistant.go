package main

import (
	"doula-cloud/api/internal/assistant"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/suggestion"
)

// An AI assistant a Practice connected (#4636, ADR-0086): where it signs a
// person in, the one address it asks, and what Settings shows of it.
func registerAssistantRoutes(g *staffauth.GatedRouter, ir *idempotency.Router, d Deps) {
	origin := ""
	if len(d.ExpectedOrigins) > 0 {
		origin = d.ExpectedOrigins[0]
	}
	assistant.Mount(g, ir, d.DB, origin)
	suggestion.Mount(g, ir)
}
