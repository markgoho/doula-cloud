// Package portal holds the Client-portal-side BFF handlers. In v1 that's
// just viewing an Engagement's basic detail -- the landing point the
// SvelteKit portal login flow redirects a Client to. Relies on
// clientauth.Middleware having already resolved the caller's
// Client/Engagement ids and opened a request-scoped *sql.Tx with
// app.current_client_id set.
package portal

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/doulapick"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/plans"
)

// Detail is an Engagement's basic detail as seen from the Client portal:
// the Practice it's at, when it is due, and one line each about her
// money, her documents and her thread.
type Detail struct {
	EngagementID string `json:"engagementId"`
	PracticeName string `json:"practiceName"`
	// PracticeTimezone is the IANA zone the Practice works in, the zone
	// every absolute time on a portal screen is read in.
	PracticeTimezone string `json:"practiceTimezone"`
	// ClientName is the signed-in Client's own name, for the portal
	// shell's avatar (#452). The portal bar is named after the Practice,
	// so without this the one thing on the bar that says "this is your
	// account, not somebody else's" has nothing to render.
	//
	// A display name rather than a column: ADR-0017 replaced `name` with
	// given/family/preferred, and `preferred_name` wins wherever a Client
	// reads her own screen -- it is the whole reason the column exists.
	// family_name is optional, so the two are joined with concat_ws rather
	// than `||`, which would null the entire expression.
	ClientName string `json:"clientName"`
	// PaidBy is who pays for her care today, the one line "Paid by {payer}"
	// (#3381): present only for a Medicaid, Managed Care or TRICARE Payer in
	// force today that an Eligibility check has confirmed. Nothing else about
	// the Payer crosses, and an unconfirmed one never does.
	PaidBy string `json:"paidBy,omitempty"`
	// UrgentCallPhone and UrgentCallLine are the number her Practice gives
	// its Clients for anything urgent, and its own words on when to call it
	// (#3933). Both are absent where the Practice set none. The line is
	// written for every Client at once and may speak of labor, so it is
	// absent where engagement.HasLivingOrExpectedBaby says no, and the
	// number stands alone.
	UrgentCallPhone string `json:"urgentCallPhone,omitempty"`
	UrgentCallLine  string `json:"urgentCallLine,omitempty"`
	// No care phase crosses (#2007): the drawings state none at any
	// width, and #293 found none true after a loss.
	//
	// CareEnded is the one exception, and it is a fact rather than a
	// phase (#2217): true once the Engagement is `completed`, so "Your
	// care" can say so in the register's one label for it, "Care ended".
	// ADR-0015 holds that label true for every Client, after a loss
	// included, and the root list already shows it. It crosses as a
	// boolean, never as the status, so the hub still has no other phase
	// it could print.
	CareEnded bool `json:"careEnded"`
	//
	// DueDate is ADR-0017's `engagements.due_date`, nullable because a
	// postpartum-only Engagement has none (#505). Absent too once any
	// birth outcome is recorded (engagement.IsBabyStillExpected): a due
	// date forecasts a birth still to come, so after a loss (#2003, as
	// #293 decided) and after a live birth (#2211) alike "Your care"
	// shows none, and says nothing in its place. The outcome itself never
	// crosses (ADR-0015), and because the date goes for every outcome,
	// its absence does not tell one outcome from another.
	DueDate *string `json:"dueDate,omitempty"`
	// CreatedAt is when the Engagement itself began (#310): the portal's
	// authenticated chrome names the Engagement she is in by it, the one
	// fact that tells two Engagements at this same Practice apart and
	// stays true for her whatever became of the pregnancy. It was dropped
	// from this DTO once before (#505, when the portal page had no use
	// for it) and is back now that the chrome does.
	CreatedAt time.Time `json:"createdAt"`
	// IsOneOfSeveral is true when her Client record at this Practice holds
	// another Engagement too (#2276), so the page names which one this is
	// with the root list's label. Engagements at two Practices already
	// read apart by the Practice's name.
	IsOneOfSeveral bool `json:"isOneOfSeveral"`
	// OffersBirthPlan is engagement.OffersBirthPlan's own resolved answer
	// -- not the Engagement's kind (#311) and not its birth outcome
	// (#294), both of which are staff-only (GLOSSARY.md's Engagement
	// entry, ADR-0015) and must never reach a Client-facing response.
	// Every portal surface that offers, links to or announces a Birth
	// Plan reads this one field, so they cannot drift apart, and because
	// it is derived on every read a corrected outcome restores the Birth
	// Plan with no separate act.
	OffersBirthPlan bool `json:"offersBirthPlan"`
	// TotalToPayCents is the sum of this Engagement's open Invoices, for
	// the hub's one line (#983, ruled on #1011). Computed by
	// payments.ClientTotalToPay, the same helper the Invoice list's own
	// total comes from, so the hub and the money screen cannot disagree.
	// Additive: 0 when nothing is owed.
	TotalToPayCents int64 `json:"totalToPayCents"`
	// OpenInvoiceCount and OnlyOpenInvoiceID (#2697) let "What happens
	// next" say money is due first: one open Invoice links straight to
	// it, several link to the list. The id is absent unless exactly one is
	// open.
	OpenInvoiceCount  int     `json:"openInvoiceCount"`
	OnlyOpenInvoiceID *string `json:"onlyOpenInvoiceId,omitempty"`
	// Contract, BirthPlan and LastMessage are the one line each that
	// "Your care" says about her documents and her thread (#2007), read
	// by the package that owns each, so the hub carries no prose, no
	// answers and no page of Messages to say one sentence. Each is absent
	// when there is nothing yet; BirthPlan is also absent wherever
	// OffersBirthPlan is false, so it never mentions a plan she cannot
	// have. BirthPlan is `omitzero`: encoding/json/v2's `omitempty` drops
	// a value that encodes as `{}`, which a plan she has not read does.
	Contract    *contracts.ClientGlance `json:"contract,omitzero"`
	BirthPlan   *plans.ClientGlance     `json:"birthPlan,omitzero"`
	LastMessage *message.Message        `json:"lastMessage,omitzero"`
	// Doulas is everyone on her care today, by name (#3932): each Doula
	// with an open, granted Attachment. Empty while nobody is on it and once
	// care has ended.
	Doulas []Doula `json:"doulas"`
	// DoulaPick is the Doulas the Client is asked to pick from (#4289), absent
	// when there is nothing to pick and always for a Support Person.
	DoulaPick *doulapick.Pick `json:"doulaPick,omitzero"`
	// SupportAccess is set when the caller is the Client's Support Person
	// (ADR-0083). ClientName is then the person whose care it is, and the
	// money, the Contract, who pays and any other care the Client has are
	// left out of this response rather than sent and hidden.
	SupportAccess *SupportAccess `json:"supportAccess,omitzero"`
}

// SupportAccess is the caller's own name and whether the Client shares
// Messages with them. ID is what a Message they wrote carries as
// supportPersonId, which tells it from one an earlier Support Person wrote.
type SupportAccess struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	SeesMessages bool   `json:"seesMessages"`
}

// DetailHandler views the caller's Engagement's basic detail. Must be
// mounted behind clientauth.Middleware.
func DetailHandler() apierr.Endpoint[Detail] {
	return clientauth.SharedHandlerOf(func(w apierr.Reply[Detail], r *http.Request, c clientauth.Call) {
		tx, clientID, engagementID := c.Tx, c.ClientID, c.EngagementID

		var d Detail
		var dueDate sql.NullString
		var kind string
		// All three selected only to answer engagement.OffersBirthPlan, and
		// none is ever assigned to a Detail field: ADR-0015 keeps the
		// kind and the birth outcome staff-only, so what crosses to the
		// portal is the derived answer alone.
		var birthOutcome *string
		var bornAlive *int
		err := tx.QueryRowContext(r.Context(),
			`SELECT e.id, p.name, p.timezone,
			        trim(concat_ws(' ', coalesce(c.preferred_name, c.given_name), c.family_name)),
			        e.due_date::text, e.created_at, e.kind::text, e.birth_outcome::text, e.babies_born_alive,
			        e.status = 'completed',
			        EXISTS(SELECT 1 FROM engagements o WHERE o.client_id = e.client_id AND o.id <> e.id),
			        COALESCE(p.urgent_call_phone, ''), COALESCE(p.urgent_call_line, '')
			 FROM engagements e
			 JOIN practices p ON p.id = e.practice_id
			 JOIN clients c ON c.id = e.client_id
			 WHERE e.id = $1 AND e.client_id = $2`,
			engagementID, clientID,
		).Scan(&d.EngagementID, &d.PracticeName, &d.PracticeTimezone, &d.ClientName, &dueDate, &d.CreatedAt, &kind, &birthOutcome, &bornAlive, &d.CareEnded, &d.IsOneOfSeveral,
			&d.UrgentCallPhone, &d.UrgentCallLine)
		if errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: clientauth.Middleware already confirmed ownership; unreachable in practice
			apierr.WriteError(w, "That care can't be found", http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if dueDate.Valid && engagement.IsBabyStillExpected(birthOutcome) {
			d.DueDate = &dueDate.String
		}
		if !engagement.HasLivingOrExpectedBaby(birthOutcome) {
			d.UrgentCallLine = ""
		}
		d.OffersBirthPlan = engagement.OffersBirthPlan(engagement.BirthPlanInputs{
			Kind: engagement.Kind(kind), BirthOutcome: birthOutcome, BabiesBornAlive: bornAlive,
		})

		if c.Support != nil {
			d.IsOneOfSeveral = false
			d.SupportAccess = &SupportAccess{ID: c.Support.ID, Name: c.Support.Name, SeesMessages: c.Support.SeesMessages}
		} else if err := readClientOnly(r.Context(), tx, engagementID, &d); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if err := readGlances(r.Context(), tx, engagementID, &d); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		doulas, err := attachedDoulas(r.Context(), tx, engagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		for _, doula := range doulas {
			d.Doulas = append(d.Doulas, doula.Doula)
		}

		if err := clientauth.RememberOpened(r.Context(), tx, engagementID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		w.JSON(http.StatusOK, d)
	})
}

// readClientOnly fills what Detail tells the Client and never a Support
// Person: the money, who pays, and the Contract.
func readClientOnly(ctx context.Context, tx *sql.Tx, engagementID string, d *Detail) error {
	var err error
	if d.TotalToPayCents, d.OpenInvoiceCount, d.OnlyOpenInvoiceID, err = payments.ClientOpenInvoices(ctx, tx, engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("portal: open invoices: %w", err)
	}
	if d.PaidBy, err = engagement.ConfirmedPayerName(ctx, tx, engagementID, clock.Now(ctx)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("portal: payer: %w", err)
	}
	contract, found, err := contracts.ClientContractGlance(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("portal: contract glance: %w", err)
	}
	if found {
		d.Contract = &contract
	}
	pick, err := doulapick.ForClient(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("portal: doula pick: %w", err)
	}
	if len(pick.Doulas) > 0 {
		d.DoulaPick = &pick
	}
	return nil
}

// readGlances fills Detail's one line each about the Birth Plan and the
// thread (#2007) from the packages that own them. A Support Person's leaves
// out whether the Client has read the Birth Plan, and the thread where the
// Client does not share it.
func readGlances(ctx context.Context, tx *sql.Tx, engagementID string, d *Detail) error {
	if d.OffersBirthPlan {
		birthPlan, found, err := plans.ClientBirthPlanGlance(ctx, tx, engagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("portal: birth plan glance: %w", err)
		}
		if found && d.SupportAccess != nil {
			birthPlan = plans.ClientGlance{}
		}
		if found {
			d.BirthPlan = &birthPlan
		}
	}
	if d.SupportAccess != nil && !d.SupportAccess.SeesMessages {
		return nil
	}
	latest, found, err := message.ClientLatest(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("portal: last message: %w", err)
	}
	if found {
		d.LastMessage = &latest
	}
	return nil
}
