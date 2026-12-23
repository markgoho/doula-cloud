package plans

import (
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
)

const noPlanInstanceFound = "no plan instance found for this engagement and plan type"

// instanceHandler is the common prologue shared by PostInstanceHandler,
// GetInstanceHandler, PatchInstanceHandler and GetBirthPlanPDFHandler: the
// :engagementId and :planType path segments, validated, and the Engagement
// confirmed to belong to the current Practice. With reach, it is also
// narrowed by ADR-0008's attachment rule, a 404 for a contractor Doula who
// is not attached. fn receives the validated plan type.
func instanceHandler[T any](fn func(w apierr.Reply[T], r *http.Request, c staffauth.Call, planType string), reach bool) apierr.Endpoint[T] {
	access := staffauth.Engagement()
	if reach {
		access = staffauth.EngagementReach(noPlanInstanceFound)
	}
	return staffauth.HandlerOf(func(w apierr.Reply[T], r *http.Request, c staffauth.Call) {
		fn(w, r, c, c.ID("planType"))
	}, staffauth.EngagementID(), planTypeGate(), access)
}
