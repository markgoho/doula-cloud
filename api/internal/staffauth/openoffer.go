package staffauth

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/personname"
)

const roleDoula = "doula"

// OpenOffer is an Offer that has to be withdrawn first, with the Engagement
// it is on. Only an Owner or an Admin is sent one, and both read each Client
// at the Practice.
type OpenOffer struct {
	OfferID        string              `json:"offerId"`
	EngagementID   string              `json:"engagementId"`
	EngagementKind engagementkind.Kind `json:"engagementKind"`
	ClientName     string              `json:"clientName"`
}

// OpenOfferConflict is what stands in the way of the change.
type OpenOfferConflict struct {
	Offers []OpenOffer `json:"offers"`
}

// OpenOfferResponse is the 409 for taking the Doula role, the Membership or
// the Invitation away from someone who holds an open Offer (#4124). Nothing
// is changed.
type OpenOfferResponse struct {
	apierr.APIError
	Conflict OpenOfferConflict `json:"conflict"`
}

// openOffers reads the Offers open at the Practice to holderID, a Staff
// member or an Invitation. The caller holds the row that sending an Offer
// locks, the Membership or the Invitation, and asks in a statement of its
// own: one that waited for that lock reads what was there before it waited.
func openOffers(ctx context.Context, tx *sql.Tx, practiceID, holderID string) ([]OpenOffer, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT o.id, e.id, e.kind::text, c.given_name, c.preferred_name, c.family_name
		   FROM engagement_offers o
		   JOIN engagements e ON e.id = o.engagement_id
		   JOIN clients c ON c.id = e.client_id
		  WHERE e.practice_id = $1 AND (o.staff_id = $2 OR o.invitation_id = $2) AND offer_live_at(o.state, o.expires_at, $3)
		  ORDER BY o.offered_at, o.id`,
		practiceID, holderID, clock.Now(ctx),
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("staffauth: read open offers: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var offers []OpenOffer
	for rows.Next() {
		var o OpenOffer
		var given string
		var preferred, family sql.NullString
		if err := rows.Scan(&o.OfferID, &o.EngagementID, &o.EngagementKind, &given, &preferred, &family); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("staffauth: scan open offer: %w", err)
		}
		o.ClientName = personname.Full(given, preferred.String, family.String)
		offers = append(offers, o)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("staffauth: iterate open offers: %w", err)
	}
	return offers, nil
}

// endsDoulaRole reports whether a change from previous to next takes the
// Doula role away.
func endsDoulaRole(previous, next []string) bool {
	return slices.Contains(previous, roleDoula) && !slices.Contains(next, roleDoula)
}

// requireNoOpenOffer refuses act while holderID has an Offer open. It comes
// before the caller's first write: Middleware commits a refusal too. field is
// the request's own field the refusal is about, or empty.
func requireNoOpenOffer(w http.ResponseWriter, r *http.Request, c Call, holderID, act, field string) (ok bool) {
	offers, err := openOffers(r.Context(), c.Tx, c.PracticeID, holderID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	if len(offers) == 0 {
		return true
	}
	writeOpenOffers(w, offers, act, field)
	return false
}

// The acts an open Offer stands in the way of, each as the end of
// "Withdraw the open Offer before you ...".
const (
	actTakeDoulaRole    = "take away the Doula role"
	actRemoveMembership = "remove this Staff member"
	actRevokeInvitation = "revoke this invitation"
)

func writeOpenOffers(w http.ResponseWriter, offers []OpenOffer, act, field string) {
	noun := "Offer"
	if len(offers) > 1 {
		noun = "Offers"
	}
	message := fmt.Sprintf("Withdraw the open %s before you %s", noun, act)
	var details map[string]string
	if field != "" {
		details = map[string]string{field: message}
	}
	apierr.WriteJSON(w, http.StatusConflict, OpenOfferResponse{
		Code: apierr.CodeOfferStillOpen, Message: message + ".", Details: details,
		Conflict: OpenOfferConflict{Offers: offers},
	})
}
