package offer

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/paymentmethod"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
)

// Summary is one Offer as either side reads it. The four decidable facts
// and the terms are the whole of what an offered-not-accepted Doula may
// read about the work (ADR-0008's fifth read column) -- there is
// deliberately no Contract figure here, a Client name only on an accepted
// Offer whose Attachment is still granted (#4503), and an Engagement id
// only on an accepted Offer she still reaches (#2269), so this one DTO is
// safe to serve to her and informative enough for the Owner who sent it.
type Summary struct {
	OfferID            string `json:"offerId"`
	State              State  `json:"state"`
	ClientFirstInitial string `json:"clientFirstInitial"`
	ClientArea         string `json:"clientArea"`
	DueDate            string `json:"dueDate"`
	// DueMonth (#2383) is the due date's year and month, "2027-02", on an
	// accepted Offer read from her own inbox only: the least identifying
	// fact that tells one birth she worked from another after #230 has
	// lapsed the rest. The Practice-side read never carries it.
	DueMonth string `json:"dueMonth,omitempty"`
	// ClientName (#4503) is on her own inbox only, and only on an accepted
	// Offer while she holds a granted Attachment on the Engagement.
	ClientName     string  `json:"clientName,omitempty"`
	AmountCents    *int64  `json:"amountCents,omitempty"`
	Terms          *string `json:"terms,omitempty"`
	EmploymentType string  `json:"employmentType"`
	OfferedAt      string  `json:"offeredAt"`
	ExpiresAt      string  `json:"expiresAt"`
	DecidedAt      *string `json:"decidedAt,omitempty"`
	// TargetName and TargetAddress name who the Offer went to. Both are
	// empty on the inbox read -- she knows who she is -- and filled on
	// the Practice-side read, which is Owner/Admin only.
	TargetName    string `json:"targetName,omitempty"`
	TargetAddress string `json:"targetAddress,omitempty"`
	// TargetStaffID and DeclineReason (#3328) are on the Practice-side read
	// alone, the first only when the Offer went to someone on Staff.
	TargetStaffID string `json:"targetStaffId,omitempty"`
	DeclineReason string `json:"declineReason,omitempty"`
	// FeePaid (#2271) is the Fee Payment that stands against the fee this
	// accepted Offer put on her Attachment, open or ended. Only her own
	// inbox carries it, and it is absent until one is recorded.
	FeePaid *FeePaid `json:"feePaid,omitempty"`
	// EngagementID (#2269) is the Engagement an accepted Offer put her
	// on, on her own inbox only and only while she still reaches it, so
	// the card links to the work. An open Offer never carries it.
	EngagementID string `json:"engagementId,omitempty"`
	// EndedOn (#2270) is the Practice's calendar day the Attachment this
	// accepted Offer granted ended, on her own inbox only.
	EndedOn string `json:"endedOn,omitempty"`
	// AcceptedOn (#2513) is the Practice's calendar day an accepted Offer
	// was accepted (ADR-0036), on her own inbox only, so it reads on the
	// same calendar as EndedOn.
	AcceptedOn string `json:"acceptedOn,omitempty"`
	// GetsWork is who gets the work this Offer is for, FamilyDecidesBy the
	// day the family decides by when they pick, and AvailableOn the
	// Practice's calendar day the Doula said yes to that (#4289).
	GetsWork        GetsWork `json:"getsWork"`
	FamilyDecidesBy string   `json:"familyDecidesBy,omitempty"`
	AvailableOn     string   `json:"availableOn,omitempty"`
	// IsFamilyPick, IsShown and FamilyMetOn are on the Practice-side read
	// alone: a Doula is not told of the family's choice before it is booked.
	IsFamilyPick bool   `json:"isFamilyPick,omitempty"`
	IsShown      bool   `json:"isShown,omitempty"`
	FamilyMetOn  string `json:"familyMetOn,omitempty"`
}

// FeePaid is what she reads of a Fee Payment: how much, how, and the day
// the Practice says it paid. The recorder's note is the Practice's own.
type FeePaid struct {
	AmountCents int64                       `json:"amountCents"`
	Method      paymentmethod.PaymentMethod `json:"method"`
	PaidOn      string                      `json:"paidOn"`
}

// ListResponse is the standard cursor-pagination envelope from
// docs/api-design.md section 4, mirroring payments.ListInvoicesResponse.
// An Offer inbox grows for as long as a Doula works at a Practice, so it
// is paginated for the reason that section gives, not because any
// current screen needs a second page.
type ListResponse struct {
	Items      []Summary `json:"items"`
	NextCursor *string   `json:"nextCursor,omitempty"`
	HasMore    bool      `json:"hasMore"`
}

// EngagementOffersResponse is one page of the Offers made on an Engagement,
// with who gets the work by those live now, and the family's day when they
// are the ones who pick.
type EngagementOffersResponse struct {
	Items      []Summary   `json:"items"`
	NextCursor *string     `json:"nextCursor,omitempty"`
	HasMore    bool        `json:"hasMore"`
	GetsWork   GetsWork    `json:"getsWork,omitempty"`
	FamilyPick *FamilyPick `json:"familyPick,omitempty"`
}

// InboxHandler serves a Staff member her own Offers, open and past --
// #230's "what a Doula reads about work she has been offered and not
// taken". Open to every Staff role at the mount: it is scoped to the
// caller's own staff_id in SQL, so there is nothing here a role
// declaration could usefully narrow.
func InboxHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		tx, staffID, reader := c.Tx, c.StaffID, c.Reader

		if err := recordLapses(r.Context(), tx, byStaffID, staffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		group, after, ok := parseInbox(w, r)
		if !ok {
			return
		}
		page, err := list(r.Context(), tx, group.encode,
			`SELECT o.id, offer_state_at(o.state, o.expires_at, $6)::text, o.client_first_initial, o.client_area, o.due_date,
			        o.amount_cents, o.terms, o.employment_type::text, o.offered_at, o.expires_at,
			        COALESCE(o.decided_at, CASE WHEN NOT offer_live_at(o.state, o.expires_at, $6) THEN o.expires_at END), '', '', fp.amount_cents, fp.method, fp.paid_on::text,
			        CASE WHEN o.state = 'accepted' THEN to_char(o.due_date, 'YYYY-MM') END,
			        -- #2269: a confined contractor reaches the Engagement
			        -- only through the open Attachment; anyone else reaches
			        -- every Engagement at the Practice (ADR-0008).
			        CASE WHEN o.state = 'accepted'
			              AND (NOT $5::boolean OR att.state = 'granted')
			             THEN o.engagement_id::text END,
			        to_char((att.ended_at AT TIME ZONE p.timezone)::date, 'YYYY-MM-DD'),
			        CASE WHEN o.state = 'accepted'
			             THEN to_char((o.decided_at AT TIME ZONE p.timezone)::date, 'YYYY-MM-DD') END,
			        NULL::text, NULL::text,
			        fam.family_decides_by::text, to_char((o.available_at AT TIME ZONE p.timezone)::date, 'YYYY-MM-DD'),
			        false, false, NULL::text, named.given_name, named.preferred_name, named.family_name, `+group.sortAt+`
			   FROM engagement_offers o
			   JOIN engagements e ON e.id = o.engagement_id
			   JOIN practices p ON p.id = e.practice_id
			   -- #4503, an access rule: the name is read only for an accepted
			   -- Offer of hers (o.staff_id = $1 below) with an Attachment still
			   -- granted to her. Every other row joins nothing.
			   LEFT JOIN clients named ON named.id = e.client_id
			    AND named.standing = 'live' AND o.state = 'accepted'
			    AND EXISTS (SELECT 1 FROM engagement_attachments held
			                 WHERE held.engagement_id = o.engagement_id AND held.staff_id = o.staff_id
			                   AND held.state = 'granted')
			   LEFT JOIN family_picks fam ON fam.id = o.family_pick_id
			   -- The Attachment in force when this Offer was accepted: the
			   -- latest granted one on the pair, opened no later than the
			   -- acceptance (attachmentstate.Grant writes both in one transaction).
			   -- An employee's carries no fee, and so no Fee Payment.
			   LEFT JOIN LATERAL (
			        SELECT ea.id, ea.ended_at, ea.state FROM engagement_attachments ea
			         WHERE o.state = 'accepted'
			           AND ea.engagement_id = o.engagement_id AND ea.staff_id = o.staff_id
			           AND ea.origin = 'granted'
			           AND ea.attached_at <= o.decided_at
			         ORDER BY ea.attached_at DESC
			         LIMIT 1
			   ) att ON true
			   LEFT JOIN LATERAL (
			        SELECT f.amount_cents, f.method::text AS method, f.paid_on
			          FROM attachment_fee_payments f
			         WHERE f.attachment_id = att.id AND `+paymentstanding.FeeStandsExpr+`
			         ORDER BY f.recorded_at DESC
			         LIMIT 1
			   ) fp ON true
			  WHERE o.staff_id = $1`+group.filter(),
			staffID, after, reader.IsAmbientContractor(), clock.Now(r.Context()))
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, page)
	})
}

// EngagementListHandler serves every Offer made on one Engagement, so the
// make-an-offer screen can show who has been asked and what each of them
// said. Owner and Admin only: it names the people offered, which is
// roster-shaped information ADR-0008's read table keeps from a Doula.
func EngagementListHandler() apierr.Endpoint[EngagementOffersResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[EngagementOffersResponse], r *http.Request, c staffauth.Call) {
		tx, engagementID := c.Tx, c.EngagementID
		if err := recordLapses(r.Context(), tx, byEngagementID, engagementID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// The target's name comes from her staff row when she has one and
		// from the Invitation's address when she does not -- an Offer to
		// an email address names nobody until it is accepted.
		after, ok := parseCursor(w, r, decodeCursor)
		if !ok {
			return
		}
		page, err := list(r.Context(), tx, encodeCursor,
			`SELECT o.id, offer_state_at(o.state, o.expires_at, $5)::text, o.client_first_initial, o.client_area, o.due_date,
			        o.amount_cents, o.terms, o.employment_type::text, o.offered_at, o.expires_at,
			        COALESCE(o.decided_at, CASE WHEN NOT offer_live_at(o.state, o.expires_at, $5) THEN o.expires_at END), COALESCE(s.name, ''), COALESCE(s.email, pi.address, ''),
			        NULL::bigint, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text,
			        o.staff_id::text, o.decline_reason,
			        fam.family_decides_by::text, to_char((o.available_at AT TIME ZONE p.timezone)::date, 'YYYY-MM-DD'),
			        COALESCE(fam.picked_offer_id = o.id, false), o.shown_at IS NOT NULL, o.family_met_on::text,
			        NULL::text, NULL::text, NULL::text, o.offered_at
			   FROM engagement_offers o
			   JOIN engagements e ON e.id = o.engagement_id
			   JOIN practices p ON p.id = e.practice_id
			   LEFT JOIN family_picks fam ON fam.id = o.family_pick_id
			   LEFT JOIN staff s ON s.id = o.staff_id
			   LEFT JOIN practice_invitations pi ON pi.id = o.invitation_id
			  WHERE o.engagement_id = $1
			    AND ($2::timestamptz IS NULL OR (o.offered_at, o.id) < ($2::timestamptz, $3::uuid))
			  ORDER BY o.offered_at DESC, o.id DESC
			  LIMIT $4`,
			engagementID, after, clock.Now(r.Context()))
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		getsWork, err := liveAnswer(r.Context(), tx, engagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		familyPick, ok, err := readFamilyPick(r.Context(), tx, engagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		resp := EngagementOffersResponse{Items: page.Items, NextCursor: page.NextCursor, HasMore: page.HasMore, GetsWork: getsWork}
		if ok {
			resp.FamilyPick = &familyPick
		}
		apierr.WriteJSON(w, http.StatusOK, resp)
	}, staffauth.EngagementID())
}

// parseCursor reads the optional ?cursor= page position, writing its own
// 400 on a malformed one rather than silently serving the first page.
func parseCursor(w http.ResponseWriter, r *http.Request, decode func(string) (cursor, error)) (*cursor, bool) {
	raw := r.URL.Query().Get("cursor")
	if raw == "" {
		return nil, true
	}
	c, err := decode(raw)
	if err != nil {
		apierr.WriteError(w, "This page of the list can't be found. Load the list again.", http.StatusBadRequest)
		return nil, false
	}
	return &c, true
}

// list runs one of the two queries above and scans one page of Summary
// rows out of it. Both select the same thirty-one columns in the same order
// and take the same first four parameters, which is what lets one scanner
// serve both; extra is the rest, ending with the instant both read an
// Offer's state at (offer_state_at), so a lapse shows as expired, dated
// at its expires_at, whether or not recordLapses has written it down.
// It asks for pageSize+1 rows and returns pageSize, so
// "is there another page" is answered without a second count query.
func list(ctx context.Context, tx *sql.Tx, encode func(time.Time, string) string, query, arg string, after *cursor, extra ...any) (ListResponse, error) {
	var afterTime *time.Time
	var afterID *string
	if after != nil {
		afterTime = &after.at
		afterID = &after.offerID
	}
	rows, err := tx.QueryContext(ctx, query, append([]any{arg, afterTime, afterID, pageSize + 1}, extra...)...) //nolint:gosec // G701: the only text spliced in is inboxGroups' own literals; every value is bound
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return ListResponse{}, fmt.Errorf("offer: query offers: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []Summary{}
	// The cursor's key is the last column, which Summary does not carry, so
	// it rides alongside.
	sortAts := []time.Time{}
	for rows.Next() {
		var s Summary
		var offeredAt, expiresAt, sortAt time.Time
		var dueDate, decidedAt sql.NullTime
		var amountCents sql.NullInt64
		var initial, area, terms, paidMethod, paidOn, dueMonth, engagementID, endedOn, acceptedOn, targetStaffID, declineReason, decidesBy, availableOn, metOn, givenName, preferredName, familyName sql.NullString
		var paidCents sql.NullInt64
		if err := rows.Scan(&s.OfferID, &s.State, &initial, &area, &dueDate,
			&amountCents, &terms, &s.EmploymentType, &offeredAt, &expiresAt, &decidedAt,
			&s.TargetName, &s.TargetAddress, &paidCents, &paidMethod, &paidOn, &dueMonth,
			&engagementID, &endedOn, &acceptedOn, &targetStaffID, &declineReason,
			&decidesBy, &availableOn, &s.IsFamilyPick, &s.IsShown, &metOn, &givenName, &preferredName, &familyName, &sortAt); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return ListResponse{}, fmt.Errorf("offer: scan offer row: %w", err)
		}
		s.ClientFirstInitial, s.ClientArea, s.DueDate = clientFields(initial, area, dueDate)
		s.OfferedAt = offeredAt.UTC().Format(time.RFC3339)
		s.ExpiresAt = expiresAt.UTC().Format(time.RFC3339)
		s.AmountCents = nullableInt64(amountCents)
		s.Terms = nullableString(terms)
		if paidCents.Valid {
			s.FeePaid = &FeePaid{AmountCents: paidCents.Int64, Method: paymentmethod.PaymentMethod(paidMethod.String), PaidOn: paidOn.String}
		}
		if decidedAt.Valid {
			decided := decidedAt.Time.UTC().Format(time.RFC3339)
			s.DecidedAt = &decided
		}
		// #230: a terminal Offer keeps the fact of the asking and loses
		// the Client's own fields, so a stale row in her history is not a
		// stranger's due date sitting in it indefinitely. #2383: an
		// accepted Offer on her inbox keeps DueMonth.
		lapseClientFields(s.State, &s.ClientFirstInitial, &s.ClientArea, &s.DueDate)
		s.DueMonth = dueMonth.String
		if givenName.Valid {
			s.ClientName = personname.Full(givenName.String, preferredName.String, familyName.String)
		}
		s.EngagementID = engagementID.String
		s.EndedOn = endedOn.String
		s.AcceptedOn = acceptedOn.String
		s.TargetStaffID = targetStaffID.String
		s.DeclineReason = declineReason.String
		s.GetsWork = getsWorkOf(decidesBy)
		s.FamilyDecidesBy = decidesBy.String
		s.AvailableOn = availableOn.String
		s.FamilyMetOn = metOn.String
		items = append(items, s)
		sortAts = append(sortAts, sortAt)
	}
	// coverage:ignore reason: DB row iteration failure, not exercised by unit tests
	if err := rows.Err(); err != nil {
		return ListResponse{}, fmt.Errorf("offer: iterate offer rows: %w", err)
	}

	page := ListResponse{Items: items, HasMore: len(items) > pageSize}
	if page.HasMore {
		page.Items = items[:pageSize]
		next := encode(sortAts[pageSize-1], page.Items[pageSize-1].OfferID)
		page.NextCursor = &next
	}
	return page, nil
}
