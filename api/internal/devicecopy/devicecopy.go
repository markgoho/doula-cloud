// Package devicecopy answers which Clients a Staff member's device may keep
// (ADR-0059, position 4, #1930). The device deletes everything the answer does
// not name, and everything of a Practice that refuses to answer, so an ended
// Attachment, an Erasure, an ended Membership and a Practice Deletion all reach
// the device through this one read.
package devicecopy

import (
	"context"
	"encoding/base64"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
)

// Response is what the caller's device may keep of one Practice.
type Response struct {
	StaffID string `json:"staffId"`
	// UnsentKey is the key material, in base64, of what this person writes with
	// no signal (#1933). It belongs to the person and not to the session, so what
	// is waiting to be sent opens again when the same person signs in again.
	UnsentKey   string       `json:"unsentKey"`
	Engagements []Engagement `json:"engagements"`
}

// Engagement is one Engagement the caller is on now, and its Client.
type Engagement struct {
	EngagementID string `json:"engagementId"`
	ClientID     string `json:"clientId"`
	ClientName   string `json:"clientName"`
}

// Mount registers both reads. Every Staff member may ask; the answer is by
// Attachment and never by role.
func Mount(g *staffauth.GatedRouter) {
	g.Get(practiceRoute+"/device-copy", staffauth.AnyStaff, Handler())
	g.Get(practiceRoute+"/device-copy/records", staffauth.AnyStaff, RecordsHandler())
}

// Handler answers the Engagements the caller holds a granted Attachment to now,
// whose Client is not erased. An Owner or an Admin with none gets none.
func Handler() apierr.Endpoint[Response] {
	return staffauth.HandlerOf(func(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
		resp, err := read(r.Context(), c)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, resp)
	})
}

func read(ctx context.Context, c staffauth.Call) (Response, error) {
	resp := Response{StaffID: c.StaffID, Engagements: []Engagement{}}
	var unsentKey []byte
	if err := c.Tx.QueryRowContext(ctx, `SELECT unsent_key FROM staff WHERE id = $1`, c.StaffID).Scan(&unsentKey); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Response{}, fmt.Errorf("devicecopy: read unsent key: %w", err)
	}
	resp.UnsentKey = base64.StdEncoding.EncodeToString(unsentKey)

	rows, err := c.Tx.QueryContext(ctx,
		`SELECT e.id, c.id, c.given_name, COALESCE(c.preferred_name, ''), COALESCE(c.family_name, '')
		   FROM engagement_attachments ea
		   JOIN engagements e ON e.id = ea.engagement_id
		   JOIN clients c ON c.id = e.client_id
		  WHERE ea.staff_id = $1 AND ea.state = 'granted'
		    AND e.practice_id = $2 AND c.standing = 'live'
		  ORDER BY e.id`,
		c.StaffID, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Response{}, fmt.Errorf("devicecopy: read engagements: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var e Engagement
		var given, preferred, family string
		if err := rows.Scan(&e.EngagementID, &e.ClientID, &given, &preferred, &family); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return Response{}, fmt.Errorf("devicecopy: scan engagement: %w", err)
		}
		e.ClientName = personname.Full(given, preferred, family)
		resp.Engagements = append(resp.Engagements, e)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return Response{}, fmt.Errorf("devicecopy: iterate engagements: %w", err)
	}
	return resp, nil
}
