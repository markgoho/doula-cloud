package engagement

import (
	"context"
	"database/sql"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/staffauth"
)

// doulaChange is what AttachDoulaHandler and TakeOffDoulaHandler resolve
// before they touch an Attachment: the caller, the Engagement locked for
// the change with its status, and the Doula being put on or taken off.
type doulaChange struct {
	tx           *sql.Tx
	reader       staffauth.Reader
	practiceID   string
	callerID     string
	engagementID string
	doulaID      string
	status       Status
	standing     clientstanding.Standing
}

// doulaChangeHandler is the route both handlers share: the Engagement and the
// Doula named in the path, the Engagement locked, and the answer of who is on.
func doulaChangeHandler(fn func(w apierr.Reply[AttachSelfResponse], r *http.Request, c doulaChange)) apierr.Endpoint[AttachSelfResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[AttachSelfResponse], r *http.Request, call staffauth.Call) {
		if c, ok := beginDoulaChange(w, r, call); ok {
			fn(w, r, c)
		}
	}, staffauth.EngagementID(), staffauth.PathID("staff", "staffId"))
}

// beginDoulaChange takes the caller and the two path ids staffauth.Handler
// parsed and locks the Engagement, writing the 404 or 500 itself.
func beginDoulaChange(w http.ResponseWriter, r *http.Request, call staffauth.Call) (c doulaChange, ok bool) {
	c = doulaChange{
		tx:           call.Tx,
		reader:       call.Reader,
		practiceID:   call.PracticeID,
		callerID:     call.StaffID,
		engagementID: call.EngagementID,
		doulaID:      call.ID("staffId"),
	}
	c.status, c.standing, ok = lockEngagementStatus(w, r, c.tx, c.engagementID, c.practiceID, msgAttachDoulaNoEngagement)
	if !ok {
		return doulaChange{}, false
	}
	return c, true
}

// grantFunc is attachment.Grant or attachment.GrantOnCall.
type grantFunc func(ctx context.Context, tx *sql.Tx, practiceID, engagementID, doulaStaffID, attachedBy string) error
