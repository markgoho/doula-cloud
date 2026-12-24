package contracts

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clock"
)

// ClientGlance is the one line the portal's "Your care" page says about
// her Contract (#2007): where it stands, and when she signed it. The
// document itself stays on the Contract page, so the hub does not carry
// its prose to say one sentence about it.
type ClientGlance struct {
	Status   string     `json:"status"`
	SignedAt *time.Time `json:"signedAt,omitempty"`
	// WaitingHours are hours added to it that the Client has still to agree to.
	WaitingHours *AddedHours `json:"waitingHours,omitzero"`
}

// ClientContractGlance reads the same Contract ClientGetContractHandler
// shows her -- the newest row her RLS lets her see, so a Draft never
// reaches her (contracts_client_visibility). found is false when she has none yet.
// tx must be a Client-portal transaction.
func ClientContractGlance(ctx context.Context, tx *sql.Tx, engagementID string) (glance ClientGlance, found bool, err error) {
	err = tx.QueryRowContext(ctx,
		`SELECT status, signed_at FROM contracts
		 WHERE engagement_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
		engagementID,
	).Scan(&glance.Status, &glance.SignedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return ClientGlance{}, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return ClientGlance{}, false, fmt.Errorf("contracts: client contract glance: %w", err)
	}
	if glance.WaitingHours, err = waitingHours(ctx, tx, engagementID, true); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return ClientGlance{}, false, err
	}
	return glance, true, nil
}

// recordFirstOpen stamps contractID with the Client's first open and records
// it as her act. A repeat or a race changes and records nothing.
func recordFirstOpen(ctx context.Context, tx *sql.Tx, engagementID, contractID string) error {
	if err := holdOwnRecord(ctx, tx); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	res, err := tx.ExecContext(ctx,
		`UPDATE contracts SET opened_at = $1 WHERE id = $2 AND opened_at IS NULL`,
		clock.Now(ctx).Truncate(time.Microsecond), contractID)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return fmt.Errorf("contracts: stamp first open: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil
	}
	reader, err := loadSigningEngagement(ctx, tx, engagementID)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return fmt.Errorf("contracts: load opening engagement: %w", err)
	}
	if err := activity.RecordOnEngagement(ctx, tx, reader.practiceID, engagementID, activity.ClientActor(reader.clientID), activity.ActionContractOpened, nil, activity.ScopedTo(reader.practiceID), activity.About(activity.DiffKeyContractID, contractID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("contracts: record contract opened: %w", err)
	}
	return nil
}

// clientContractHandler runs handle on the Client's Contract, answering 404
// when she has none.
func clientContractHandler[T any](handle func(w apierr.Reply[T], r *http.Request, c clientauth.Call, ct contractRow)) apierr.Endpoint[T] {
	return clientauth.HandlerOf(func(w apierr.Reply[T], r *http.Request, c clientauth.Call) {
		ct, ok := requireContract(w, r, c.Tx, c.EngagementID)
		if !ok {
			return
		}
		handle(w, r, c, ct)
	})
}

// ClientGetContractHandler views the Contract for the Client-portal
// caller's Engagement -- read-only, no PUT/POST route for this
// population; the signing flow itself is #70. clientauth.Middleware has
// already confirmed the caller's Client owns :engagementId; Postgres RLS
// (contracts_client_visibility, 00017_contracts_client_visibility.sql) is
// what actually keeps a Draft Contract unreachable here -- fetchContract
// finds no row and this handler 404s, the same "zero rows, not an
// error" shape plans.ClientGetBirthPlanHandler relies on. Must be
// mounted behind clientauth.Middleware.
func ClientGetContractHandler() apierr.Endpoint[ContractResponse] {
	return clientContractHandler(func(w apierr.Reply[ContractResponse], r *http.Request, c clientauth.Call, ct contractRow) {
		writeClientContract(w, r, c.Tx, http.StatusOK, shownToClient(c.EngagementID, ct))
	})
}

func shownToClient(engagementID string, ct contractRow) ContractResponse {
	out := contractBody(engagementID, ct)
	out.ID, out.Version = ct.ID, ct.Version
	return out
}

// ClientPostOpenContractHandler records that the Client has her Sent
// Contract on screen (#2974). Only this POST counts, never the GET, which
// is preloaded; the first wins and a repeat answers the same.
func ClientPostOpenContractHandler() apierr.Endpoint[apierr.NoBody] {
	return clientContractHandler(func(w apierr.Reply[apierr.NoBody], r *http.Request, c clientauth.Call, ct contractRow) {
		if ok, refusal := TransitionOpen.Check(ct.Status); !ok {
			apierr.WriteError(w, refusal, http.StatusConflict)
			return
		}
		if err := recordFirstOpen(r.Context(), c.Tx, c.EngagementID, ct.ID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
