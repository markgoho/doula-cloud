package session

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/staffauth"
)

// SignedInAs says whose session this browser holds.
type SignedInAs string

// The values GET /api/session answers with.
const (
	SignedInAsStaff  SignedInAs = "staff"
	SignedInAsClient SignedInAs = "client"
	SignedInAsNobody SignedInAs = "nobody"
)

// CurrentResponse is GET /api/session's body. Staff and Client are each
// absent when the session is not theirs, and also when it is but matches
// no Staff row or Client.
type CurrentResponse struct {
	SignedInAs SignedInAs                  `json:"signedInAs"`
	Staff      *staffauth.SessionResponse  `json:"staff,omitempty"`
	Client     *clientauth.SessionResponse `json:"client,omitempty"`
}

// CurrentHandler answers "is anyone signed in?" with a 200 whatever the
// answer is (#4291). A signed-in screen reads its own population's session
// instead, where no session is a 401.
func CurrentHandler(db *sql.DB) apierr.Endpoint[CurrentResponse] {
	return apierr.Respond(func(w apierr.Reply[CurrentResponse], r *http.Request) {
		uid, secondFactor, found, err := authn.CurrentSession(w, r, db)
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !found {
			w.JSON(http.StatusOK, CurrentResponse{SignedInAs: SignedInAsNobody})
			return
		}

		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: DB connection failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		resp, err := resolveCurrent(r.Context(), tx, uid, secondFactor)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, resp)
	})
}

func resolveCurrent(ctx context.Context, tx *sql.Tx, uid string, secondFactor bool) (CurrentResponse, error) {
	if authn.TierOf(uid) == authn.TierPortal {
		resp := CurrentResponse{SignedInAs: SignedInAsClient}
		client, found, err := clientauth.ResolveSession(ctx, tx, uid)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return CurrentResponse{}, fmt.Errorf("session: resolve client session: %w", err)
		}
		if found {
			resp.Client = &client
		}
		return resp, nil
	}

	resp := CurrentResponse{SignedInAs: SignedInAsStaff}
	staff, found, err := staffauth.ResolveSession(ctx, tx, uid, secondFactor)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CurrentResponse{}, fmt.Errorf("session: resolve staff session: %w", err)
	}
	if found {
		resp.Staff = &staff
	}
	return resp, nil
}
