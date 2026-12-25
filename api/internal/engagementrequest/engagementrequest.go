// Package engagementrequest is the Staff-side BFF surface for ADR-0017's
// Engagement Request: the four decision endpoints (request, approve,
// refuse, withdraw), the approval screen's own read (detail.go), and the
// act that turns an approval into an Engagement.
// Approval is the only path anywhere in the codebase that inserts an
// engagements row -- see approve() in approve.go, shared by ApproveHandler
// and RequestHandler's solo-Practice collapsed path.
package engagementrequest

import (
	"context"
	"database/sql"
	"fmt"

	"doula-cloud/api/internal/staffauth"
)

// State is the engagement_request_state enum (00042).
type State string

// The engagement_request_state values this package writes
// and compares against in Go.
const (
	statePending   State = "pending"
	stateApproved  State = "approved"
	stateRefused   State = "refused"
	stateWithdrawn State = "withdrawn"
)

// validKinds mirrors the engagement_kind enum (00042).
var validKinds = map[string]bool{kindBirth: true, "postpartum": true}

const kindBirth = "birth"

// DecisionResponse reports the state a Request ended up in -- the same
// shape for refuse and withdraw, mirroring offer.DecisionResponse.
type DecisionResponse struct {
	RequestID string `json:"requestId"`
	State     State  `json:"state"`
}

// isContractorOriginator reports whether reader is barred from
// originating an Engagement Request -- ADR-0017's "a contractor
// originates nothing" -- unless she also holds approval authority
// herself (the solo-Practice case: an Owner or Admin who happens to work
// under a contractor employment type stays admitted).
func isContractorOriginator(reader staffauth.Reader) bool {
	return reader.IsAmbientContractor()
}

// mayApproveDirectly reports whether reader already holds approval
// authority -- ADR-0017's "where the requester already holds approval
// authority, request and approval are one act", independent of
// employment type.
func mayApproveDirectly(reader staffauth.Reader) bool {
	return reader.IsOwnerOrAdmin()
}

// hasLiveEngagement reports whether clientID already holds an Engagement
// that has not completed -- ADR-0017's "a second live Engagement warns,
// never refuses", surfaced at both request time and approval time.
func hasLiveEngagement(ctx context.Context, tx *sql.Tx, clientID string) (bool, error) {
	var has bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM engagements WHERE client_id = $1 AND status <> 'completed')`,
		clientID,
	).Scan(&has)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("engagementrequest: check live engagement: %w", err)
	}
	return has, nil
}
