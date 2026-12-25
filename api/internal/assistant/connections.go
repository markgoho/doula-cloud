package assistant

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
)

// Connection is one assistant a person connected to the Practice.
type Connection struct {
	ID        string `json:"id"`
	Assistant ID     `json:"assistant"`
	Name      string `json:"name"`
	// ConnectedBy is the person whose assistant it is.
	ConnectedBy string     `json:"connectedBy"`
	IsYours     bool       `json:"isYours"`
	ConnectedAt time.Time  `json:"connectedAt"`
	LastUsedAt  *time.Time `json:"lastUsedAt,omitzero"`
}

// ListResponse is the Practice's assistants. Address is what a person gives
// an assistant to start with.
type ListResponse struct {
	Allowed bool         `json:"allowed"`
	Address string       `json:"address"`
	Items   []Connection `json:"items"`
}

func (s service) list() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		allowed, err := isAllowed(r.Context(), c.Tx, c.PracticeID)
		var items []Connection
		if err == nil {
			items, err = connections(r.Context(), c.Tx, c.PracticeID, c.StaffID)
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, ListResponse{Allowed: allowed, Address: s.origin + mcpPath, Items: items})
	})
}

// connections leaves out one that holds nothing it could be used with: its
// code was never collected, or it was not used for as long as a refresh token
// lasts.
func connections(ctx context.Context, tx *sql.Tx, practiceID, staffID string) ([]Connection, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT c.id, c.assistant, s.name, c.staff_id = $2, c.connected_at, c.last_used_at
		   FROM assistant_connections c JOIN staff s ON s.id = c.staff_id
		  WHERE c.practice_id = $1
		    AND EXISTS (SELECT 1 FROM assistant_tokens t
		                 WHERE t.connection_id = c.id AND t.spent_at IS NULL AND t.expires_at > $3)
		  ORDER BY c.connected_at, c.id`, practiceID, staffID, clock.Now(ctx))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("assistant: list connections: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []Connection{}
	for rows.Next() {
		var item Connection
		if err := rows.Scan(&item.ID, &item.Assistant, &item.ConnectedBy, &item.IsYours, &item.ConnectedAt, &item.LastUsedAt); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return nil, fmt.Errorf("assistant: scan connection: %w", err)
		}
		k, _ := byID(item.Assistant)
		item.Name = k.name
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("assistant: list connections: %w", err)
	}
	return items, nil
}

// ConnectRequest is a person's yes to an assistant. Challenge and State came
// from the assistant, through the page.
type ConnectRequest struct {
	Assistant ID     `json:"assistant"`
	Challenge string `json:"challenge"`
	State     string `json:"state"`
}

// ConnectResponse is where the browser goes next, back to the assistant with
// a code that is good once and for five minutes.
type ConnectResponse struct {
	ReturnTo string `json:"returnTo"`
}

// MsgOff is the refusal while assistants can't be connected to the Practice.
const MsgOff = "AI assistants are off for this Practice"

func (s service) connect() apierr.Endpoint[ConnectResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ConnectResponse], r *http.Request, c staffauth.Call) {
		var req ConnectRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		k, ok := byID(req.Assistant)
		if !ok || !challengePattern.MatchString(req.Challenge) || len(req.State) > maxState {
			apierr.WriteError(w, msgBadAuthorize, http.StatusBadRequest)
			return
		}
		isOpen, err := open(r.Context(), c.Tx, c.PracticeID)
		if err == nil && isOpen {
			isOpen, err = stillMayConnect(r.Context(), c)
		}
		if err == nil && !isOpen {
			apierr.WriteError(w, MsgOff, http.StatusConflict)
			return
		}
		var code string
		if err == nil {
			code, err = connectAs(r.Context(), c, k, req.Challenge)
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, ConnectResponse{ReturnTo: s.answer(k, req.State, url.Values{string(kindCode): {code}})})
	})
}

// stillMayConnect locks what a connection stands on: the Practice's switch,
// the role and the session. Whoever ends one of them at the same moment
// either is seen here, or waits and then ends the connection too.
func stillMayConnect(ctx context.Context, c staffauth.Call) (bool, error) {
	res, err := c.Tx.ExecContext(ctx,
		`SELECT 1 FROM practices p
		   JOIN practice_memberships m ON m.practice_id = p.id AND m.staff_id = $2
		   JOIN staff s ON s.id = m.staff_id
		   JOIN sessions n ON n.identity_uid = s.identity_uid
		  WHERE p.id = $1 AND NOT p.assistants_off AND m.roles && '{owner,admin}'::practice_role[]
		    FOR SHARE OF p, m, n`, c.PracticeID, c.StaffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("assistant: lock what a connection stands on: %w", err)
	}
	n, err := res.RowsAffected()
	return n > 0, err //nolint:wrapcheck // pgx always knows the count
}

// connectAs replaces the person's own connection of k, if there is one, and
// makes the code its assistant collects.
func connectAs(ctx context.Context, c staffauth.Call, k known, challenge string) (code string, err error) {
	if _, err := c.Tx.ExecContext(ctx,
		`DELETE FROM assistant_connections WHERE practice_id = $1 AND staff_id = $2 AND assistant = $3`, c.PracticeID, c.StaffID, k.id,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("assistant: replace connection: %w", err)
	}
	var id string
	if err := c.Tx.QueryRowContext(ctx,
		`INSERT INTO assistant_connections (practice_id, staff_id, assistant, second_factor, connected_at)
		 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		c.PracticeID, c.StaffID, k.id, staffauth.SecondFactor(ctx), clock.Now(ctx),
	).Scan(&id); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("assistant: connect: %w", err)
	}
	if err := record(ctx, c, activity.ActionAssistantConnected, map[string]string{activity.DiffKeyAssistant: string(k.id)}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", err
	}
	return issue(ctx, c.Tx, id, kindCode, challenge, codeLife)
}

func record(ctx context.Context, c staffauth.Call, action activity.PracticeAction, diff map[string]string) error {
	if err := activity.RecordPracticeChange(ctx, c.Tx, c.PracticeID, c.StaffID, string(action), diff); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("assistant: record: %w", err)
	}
	return nil
}

func (s service) disconnect() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		var assistant, connectedBy string
		err := c.Tx.QueryRowContext(r.Context(),
			`DELETE FROM assistant_connections WHERE id = $1 AND practice_id = $2 RETURNING assistant, staff_id`,
			c.ID("connectionId"), c.PracticeID).Scan(&assistant, &connectedBy)
		if errors.Is(err, sql.ErrNoRows) {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if err == nil {
			err = record(r.Context(), c, activity.ActionAssistantDisconnected,
				map[string]string{activity.DiffKeyAssistant: assistant, activity.DiffKeyConnectedStaffID: connectedBy})
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}, staffauth.PathID("connection", "connectionId"))
}

// AllowedRequest is an Owner's switch for the whole Practice.
type AllowedRequest struct {
	Allowed *bool `json:"allowed"`
}

const msgAllowedNeeded = "Choose whether assistants can connect"

func (s service) setAllowed() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		var req AllowedRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if req.Allowed == nil {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "allowed", msgAllowedNeeded)
			return
		}
		if err := allow(r.Context(), c, *req.Allowed); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

// allow moves the switch. Off ends every connection at the Practice, so
// turning it on again brings none back.
func allow(ctx context.Context, c staffauth.Call, allowed bool) error {
	res, err := c.Tx.ExecContext(ctx, `UPDATE practices SET assistants_off = $2 WHERE id = $1 AND assistants_off <> $2`, c.PracticeID, !allowed)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("assistant: set allowed: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return nil
	}
	if allowed {
		return record(ctx, c, activity.ActionAssistantsTurnedOn, nil)
	}
	if _, err := c.Tx.ExecContext(ctx, `DELETE FROM assistant_connections WHERE practice_id = $1`, c.PracticeID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("assistant: end every connection: %w", err)
	}
	return record(ctx, c, activity.ActionAssistantsTurnedOff, nil)
}
