// Package opsapi holds the bodies doula-ops answers with (ADR-0062, ADR-0081).
// They live outside package main so the generator can read them from the route
// table and write ops/src/lib/bff.generated.ts.
package opsapi

// SessionView is the signed-in operator.
type SessionView struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

// Health is the body of the health check.
type Health struct {
	Status string `json:"status"`
}
