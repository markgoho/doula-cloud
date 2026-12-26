// Package reminder is what every reminder a Staff member sends a Client by
// hand has in common, whether it is about a Contract (#2951) or an Invoice
// (#3299): whether it can reach the Client at all, why it is withheld, and
// what became of its mail.
package reminder

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/portalinvite"
)

// Delivery is what became of a reminder's mail, as a Staff screen says it.
type Delivery string

// A reminder's delivery.
const (
	Queued       Delivery = "queued"
	Sent         Delivery = "sent"
	NotDelivered Delivery = "not_delivered"
)

// DeliveryOf maps an outbox status to what a reader is told. A skipped
// row is one its record moved past before it went out; she was not
// emailed, so it reads as not delivered.
func DeliveryOf(status string) Delivery {
	switch status {
	case "pending":
		return Queued
	case "sent":
		return Sent
	default:
		return NotDelivered
	}
}

// Withheld is why a reminder is not offered. The screen words each one; the
// endpoint refuses with a sentence.
type Withheld string

// The reasons a reminder is withheld.
const (
	EmailedToday  Withheld = "emailed_today"
	RemindedToday Withheld = "reminded_today"
	OnItsWay      Withheld = "on_its_way"
	NotInvited    Withheld = "not_invited"
	InviteLost    Withheld = "invite_lost"
	NotJoined     Withheld = "not_joined"
	NoAccess      Withheld = "no_access"
	Merged        Withheld = "merged"
)

// TodayReason is why a Client already emailed today is not emailed again.
func TodayReason(wasReminded bool) Withheld {
	if wasReminded {
		return RemindedToday
	}
	return EmailedToday
}

// The refusals for a Client the reminder could not reach, one for each way
// she cannot be brought to the portal.
const (
	msgNoInvite      = "This Client hasn't been invited to the portal yet, so a reminder has nowhere to go."
	msgRefused       = "This Client signs in through another record, so a reminder from this one has nowhere to go."
	msgExpired       = "This Client's portal invite has expired, so a reminder has nowhere to go. Send a new portal invite first."
	msgWithdrawn     = "This Client's portal invite was withdrawn, so a reminder has nowhere to go. Send a new portal invite first."
	msgNotDelivered  = "This Client's portal invite didn't arrive, so a reminder has nowhere to go. Send a new portal invite first."
	msgNotJoined     = "This Client hasn't accepted the portal invite yet, so a reminder has nowhere to go."
	msgAccessRemoved = "This Client no longer has portal access, so a reminder has nowhere to go."
)

// Reach is whether a reminder can reach a Client at all and, when Withheld
// is set, why not, with the sentence the endpoint refuses with.
type Reach struct {
	Withheld Withheld
	Refusal  string
	// isJoined is whether the Client signs in already.
	isJoined bool
}

// OnceJoined is r for a mail that carries no invitation, so only a Client who
// signs in already can open what it is about.
func (r Reach) OnceJoined() Reach {
	if r.Withheld != "" || r.isJoined {
		return r
	}
	return Reach{Withheld: NotJoined, Refusal: msgNotJoined}
}

const clientsReachQuery = `SELECT c.id::text, c.standing::text, ` + portalinvite.HerAccessColumns + `
	   FROM clients c` + portalinvite.HerAccessJoin + `
	  WHERE c.id::text = ANY($1)`

// ClientsReach reads, for each of clientIDs, whether a reminder can reach
// her: check, the Act's own, must admit her record's standing, and the
// portal must be open to her.
func ClientsReach(ctx context.Context, tx *sql.Tx, clientIDs []string, now time.Time, check func(clientstanding.Standing) (bool, string)) (map[string]Reach, error) {
	rows, err := tx.QueryContext(ctx, clientsReachQuery, clientIDs)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("reminder: read clients' reach: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := map[string]Reach{}
	for rows.Next() {
		var (
			id, standing     string
			stored, delivery sql.NullString
			expiresAt        sql.NullTime
		)
		if err := rows.Scan(&id, &standing, &stored, &expiresAt, &delivery); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("reminder: scan client's reach: %w", err)
		}
		if ok, refusal := check(clientstanding.Standing(standing)); !ok {
			out[id] = Reach{Withheld: Merged, Refusal: refusal}
			continue
		}
		out[id] = reachOf(portalinvite.Derive(stored, expiresAt, delivery, now))
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("reminder: iterate clients' reach: %w", err)
	}
	return out, nil
}

func reachOf(access *portalinvite.Access) Reach {
	if access.CanReachPortal() {
		return Reach{isJoined: access.State == portalinvite.StateAccepted}
	}
	if access == nil {
		return Reach{Withheld: NotInvited, Refusal: msgNoInvite}
	}
	switch access.State {
	case portalinvite.StateRefused:
		return Reach{Withheld: NoAccess, Refusal: msgRefused}
	case portalinvite.StateUnlinked:
		return Reach{Withheld: NoAccess, Refusal: msgAccessRemoved}
	case portalinvite.StateExpired:
		return Reach{Withheld: InviteLost, Refusal: msgExpired}
	case portalinvite.StateRevoked:
		return Reach{Withheld: InviteLost, Refusal: msgWithdrawn}
	case portalinvite.StateInvited, portalinvite.StateAccepted:
		// An invitation she has not lost: the reminder is refused because
		// it never arrived, which the sentence below says.
	}
	return Reach{Withheld: InviteLost, Refusal: msgNotDelivered}
}
