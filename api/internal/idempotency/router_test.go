package idempotency_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/idempotency"
)

// discardMounter stands in for staffauth.GatedRouter, which is what
// actually holds the mux in the BFF. These tests are about the registry,
// not about routing, so it keeps nothing -- and never invokes the
// handler it's given, since Router now wraps every handler in
// staffauth.Middleware before handing it here, and that panics on a nil
// *sql.DB if actually served.
type discardMounter struct{}

func (discardMounter) Write(string, http.Handler) {}

func (discardMounter) GatedWrite(string, []string, http.Handler) {}

// ownerRole and adminRole are named once so golangci-lint's goconst check
// doesn't see the two role literals repeated raw across this file's
// ExemptGated tests.
const (
	ownerRole = "owner"
	adminRole = "admin"
)

// TestRouter_ExemptDoorsPanicWithoutAReason mirrors
// staffauth.TestGatedRouter_ExemptPanicsWithoutAReason: an exemption
// nobody had to justify is not a declaration, so every exempting door
// refuses one -- Exempt, ExemptGated (Exempt plus a role declaration) and
// PortalExempt, whose portal write left unwrapped must say why under the
// same rule (#1924).
func TestRouter_ExemptDoorsPanicWithoutAReason(t *testing.T) {
	cases := map[string]func(*idempotency.Router){
		"Exempt": func(rt *idempotency.Router) {
			rt.Exempt("/api/practices/{practiceId}/website", "", false, http.NotFoundHandler())
		},
		"ExemptGated": func(rt *idempotency.Router) {
			rt.ExemptGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void",
				"", true, []string{ownerRole, adminRole}, http.NotFoundHandler())
		},
		"PortalExempt": func(rt *idempotency.Router) {
			rt.PortalExempt("POST /api/portal/feedback", "", http.NotFoundHandler())
		},
		"PublicExempt": func(rt *idempotency.Router) {
			rt.PublicExempt("POST /api/public/practices/{slug}/consultation-requests", "", http.NotFoundHandler())
		},
	}
	for name, register := range cases {
		t.Run(name, func(t *testing.T) {
			defer func() {
				if r := recover(); r == nil {
					t.Fatalf("expected %s to panic on an empty reason, it did not", name)
				}
			}()
			register(idempotency.NewRouter(discardMounter{}, nil))
		})
	}
}

// TestRouter_RegistryIsWalkable proves every mutating route registered
// through Router carries a declaration -- either Replayable or a non-empty
// Reason -- the table a guardrail-shaped test walks against the real route
// table routes() builds.
func TestRouter_RegistryIsWalkable(t *testing.T) {
	rt := idempotency.NewRouter(discardMounter{}, nil)
	rt.Replayable("POST /api/practices/{practiceId}/clients", false, http.NotFoundHandler())
	rt.Exempt("PUT /api/practices/{practiceId}/website", "PUT replaces the declaration wholesale", false, http.NotFoundHandler())

	routes := rt.Routes()
	if len(routes) != 2 {
		t.Fatalf("Routes() = %d entries, want 2", len(routes))
	}
	for _, route := range routes {
		if !route.Replayable && route.Reason == "" {
			t.Fatalf("route %q is neither Replayable nor carries an exemption reason", route.Pattern)
		}
		if route.Replayable && route.Reason != "" {
			t.Fatalf("route %q is Replayable but also carries a Reason, want it empty", route.Pattern)
		}
	}
}

// TestRouter_ExemptWithoutReplayableAreDistinguishable confirms Replayable
// and Exempt entries are told apart by the Replayable flag, not by
// inspecting Reason -- the same shape staffauth.GatedRoute's Exempt field
// gives GatedRoute.
func TestRouter_ExemptWithoutReplayableAreDistinguishable(t *testing.T) {
	rt := idempotency.NewRouter(discardMounter{}, nil)
	rt.Exempt("DELETE /api/practices/{practiceId}/push-subscriptions", "delete; a retry deletes nothing further", false, http.NotFoundHandler())

	routes := rt.Routes()
	if len(routes) != 1 {
		t.Fatalf("Routes() = %d entries, want 1", len(routes))
	}
	if routes[0].Replayable {
		t.Fatal("Exempt entry reports Replayable = true, want false")
	}
	if routes[0].Reason == "" {
		t.Fatal("Exempt entry carries no reason")
	}
}

// TestRouter_AttachingIsRecordedOnBothDeclarations proves attaching=true
// is visible on the registry regardless of which door registered the
// route -- write_gate_guardrail_test.go's
// TestRoutes_NoEngagementWriteBypassesTheAttachingWriteGate (#836) walks
// this field instead of scanning source for staffauth.AttachingWrite(.
func TestRouter_AttachingIsRecordedOnBothDeclarations(t *testing.T) {
	rt := idempotency.NewRouter(discardMounter{}, nil)
	rt.Replayable("POST /api/practices/{practiceId}/engagements/{engagementId}/visits", true, http.NotFoundHandler())
	rt.Exempt("PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}",
		"plain UPDATE; a retry is a no-op", true, http.NotFoundHandler())
	rt.Replayable("POST /api/practices/{practiceId}/clients", false, http.NotFoundHandler())

	routes := rt.Routes()
	if len(routes) != 3 {
		t.Fatalf("Routes() = %d entries, want 3", len(routes))
	}
	if !routes[0].Attaching {
		t.Errorf("route %q Attaching = false, want true", routes[0].Pattern)
	}
	if !routes[1].Attaching {
		t.Errorf("route %q Attaching = false, want true", routes[1].Pattern)
	}
	if routes[2].Attaching {
		t.Errorf("route %q Attaching = true, want false", routes[2].Pattern)
	}
}

// TestRouter_ExemptGatedRecordsRoles proves a route registered through
// ExemptGated carries its role declaration on the registry --
// TestRoutes_EveryMutatingWriteDeclaresRolesOrIsExempt (#1028, which
// replaced #970's Contract-only list) walks this field against the real
// route table routes() builds.
func TestRouter_ExemptGatedRecordsRoles(t *testing.T) {
	rt := idempotency.NewRouter(discardMounter{}, nil)
	rt.ExemptGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void",
		"state-guarded", true, []string{ownerRole, adminRole}, http.NotFoundHandler())
	rt.Exempt("PUT /api/practices/{practiceId}/website", "PUT replaces the declaration wholesale", false, http.NotFoundHandler())

	routes := rt.Routes()
	if len(routes) != 2 {
		t.Fatalf("Routes() = %d entries, want 2", len(routes))
	}
	if len(routes[0].Roles) != 2 {
		t.Fatalf("ExemptGated route Roles = %v, want [owner admin]", routes[0].Roles)
	}
	if len(routes[1].Roles) != 0 {
		t.Fatalf("plain Exempt route Roles = %v, want empty", routes[1].Roles)
	}
}

// TestRouter_ReplayableGatedRecordsRoles proves a route registered
// through ReplayableGated carries both its Replayable flag and its role
// declaration on the registry -- the field
// TestRoutes_EveryMutatingWriteDeclaresRolesOrIsExempt (#1028) walks
// against the real route table routes() builds, the same one the
// ExemptGated test above covers. Registered twice, attaching=true and
// attaching=false, so both of ReplayableGated's branches run.
func TestRouter_ReplayableGatedRecordsRoles(t *testing.T) {
	rt := idempotency.NewRouter(discardMounter{}, nil)
	rt.ReplayableGated("POST /api/practices/{practiceId}/engagements/{engagementId}/widgets",
		true, []string{ownerRole, adminRole}, http.NotFoundHandler())
	rt.ReplayableGated("POST /api/practices/{practiceId}/invoices/{invoiceId}/payments",
		false, []string{ownerRole, adminRole}, http.NotFoundHandler())

	routes := rt.Routes()
	if len(routes) != 2 {
		t.Fatalf("Routes() = %d entries, want 2", len(routes))
	}
	for _, route := range routes {
		if !route.Replayable {
			t.Errorf("route %q Replayable = false, want true", route.Pattern)
		}
		if route.Reason != "" {
			t.Errorf("route %q Reason = %q, want empty", route.Pattern, route.Reason)
		}
		if len(route.Roles) != 2 {
			t.Errorf("route %q Roles = %v, want [owner admin]", route.Pattern, route.Roles)
		}
	}
	if !routes[0].Attaching {
		t.Error("first route Attaching = false, want true")
	}
	if routes[1].Attaching {
		t.Error("second route Attaching = true, want false")
	}
}

// TestRouter_PublicExemptRecordsItsStance proves the public door lands on
// the registry marked Public, with its reason and no Portal flag.
func TestRouter_PublicExemptRecordsItsStance(t *testing.T) {
	rt := idempotency.NewRouter(discardMounter{}, nil)
	rt.PublicExempt("POST /api/public/practices/{slug}/consultation-requests", "a repeat within a day is answered, not stored", http.NotFoundHandler())

	routes := rt.Routes()
	if len(routes) != 1 {
		t.Fatalf("Routes() = %d entries, want 1", len(routes))
	}
	if !routes[0].Public || routes[0].Portal || routes[0].Replayable || routes[0].Reason == "" {
		t.Errorf("PublicExempt route = %+v, want Public, not Portal, not Replayable, a Reason", routes[0])
	}
}

// TestRouter_PortalDoorsRecordTheirStance proves PortalReplayable and
// PortalExempt each land on the registry marked Portal, with the
// Replayable flag or the reason their door means -- the fields
// TestRoutes_EveryPortalWriteDeclaresAnIdempotencyStance walks against
// the real route table.
func TestRouter_PortalDoorsRecordTheirStance(t *testing.T) {
	rt := idempotency.NewRouter(discardMounter{}, nil)
	rt.PortalReplayable("POST /api/portal/engagements/{engagementId}/messages", http.NotFoundHandler())
	rt.PortalExempt("POST /api/portal/feedback", "redundant feedback is better than none", http.NotFoundHandler())
	rt.PortalReplayableOpenTo(clientauth.ReachCare, "POST /api/portal/engagements/{engagementId}/other", http.NotFoundHandler())

	routes := rt.Routes()
	if len(routes) != 3 {
		t.Fatalf("Routes() = %d entries, want 3", len(routes))
	}
	if !routes[2].Portal || !routes[2].Replayable || routes[2].Reason != "" {
		t.Errorf("PortalReplayableOpenTo route = %+v, want Portal, Replayable, no Reason", routes[2])
	}
	if !routes[0].Portal || !routes[0].Replayable || routes[0].Reason != "" {
		t.Errorf("PortalReplayable route = %+v, want Portal, Replayable, no Reason", routes[0])
	}
	if !routes[1].Portal || routes[1].Replayable || routes[1].Reason == "" {
		t.Errorf("PortalExempt route = %+v, want Portal, not Replayable, a Reason", routes[1])
	}
}
