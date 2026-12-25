package client

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/supportperson"
)

// MergeRequest is gate two's "This is her" act (ADR-0017's amendment,
// #727): the full-object shape EditRequest already uses -- what was
// typed for the record at OtherClientID's path, not yet saved -- plus
// the id of the Client it was found to collide with. There is no
// Override here: gate two's other answer, "No, a different person", is
// EditHandler's existing Override, retried against the plain edit path,
// never this one.
type MergeRequest struct {
	Record
	OtherClientID string `json:"otherClientId"`
	// EndPortalAccess is EditRequest.EndPortalAccess, for a merge.
	EndPortalAccess bool `json:"endPortalAccess,omitzero"`
}

// MergeResponse is what a merge returns: the survivor's folded record,
// the id of the record absorbed into it, and a count of what moved. The
// counts are the response's own audit -- a Practice reading them can see
// that an Engagement changed hands, without the response ever naming a
// value that belonged to the absorbed woman.
type MergeResponse struct {
	Record
	MergedFrom string      `json:"mergedFrom"`
	Moved      movedCounts `json:"moved"`
}

// MergeHandler merges two Client records into one (#813, ADR-0040).
// Direction never depends on which record is open: the record carrying
// history survives, and where the two are alike the older row survives
// -- resolveMergeDirection. clientId on the path is the record open for
// editing; its freshly typed values (the request body) are what would
// have been saved had gate two not fired.
//
// Everything that follows the woman moves to the survivor: her
// Engagements, her Engagement Requests and her accepted portal accounts.
// A pending invitation is revoked rather than moved. Two things
// deliberately do not move, and neither is an omission: her data key and
// the diffs sealed under it (ADR-0027 and ADR-0022's append-only rule --
// the merged Client carries two audit trails permanently), and her
// Stripe Customers (00076 grants no UPDATE on that table at all). Both
// are reached by erasure instead, which shreds both keys and deletes
// both records' Customers.
//
// Refused, with 409, when both records hold a pending Engagement Request
// of one kind (00042's unique index would otherwise raise a constraint
// violation on the move); when OtherClientID is already erased
// (ADR-0027: never a merge target) or already merged into a third row
// (no chains); or when the two ids are the same. Must be mounted behind
// staffauth.Middleware.
func MergeHandler() apierr.Endpoint[MergeResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[MergeResponse], r *http.Request, c staffauth.Call) {
		sourceOnFile, ok := requireMergeSource(w, r, c)
		if !ok {
			return
		}

		var req MergeRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if !normalizeAndValidate(w, &req.Record) {
			return
		}
		req.ID = c.ClientID
		otherClientID := req.OtherClientID
		if !staffauth.ParseUUID(w, "otherClient", otherClientID) {
			return
		}
		plan, ok := planMergeWith(w, r, c, otherClientID, req.Record, sourceOnFile)
		if !ok {
			return
		}
		survivorID, absorbedID, survivorOnFile := plan.SurvivorID, plan.AbsorbedID, plan.SurvivorOnFile
		if plan.PendingKind != "" {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition,
				"Both records have a "+plan.PendingKind+" request waiting. Answer one of them before you merge the records.", nil)
			return
		}

		ending, ok := portalAccessEnding(w, r, c.Tx, []string{survivorID, absorbedID}, plan.Merged, req.EndPortalAccess)
		if !ok {
			return
		}

		// The tombstone goes first, and that ordering is load-bearing
		// rather than tidy. The narrowed engagements_freeze_outcome
		// trigger and both SECURITY DEFINER functions (00112) take this
		// row as their precondition, so the database verifies a merge is
		// under way from a durable fact rather than from a session flag
		// this handler would otherwise have to be trusted to set.
		if err := setMergedInto(r.Context(), c.Tx, absorbedID, survivorID, c.StaffID, clock.Now(r.Context()).UTC()); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		moved, err := moveAttachments(r.Context(), c.Tx, c.PracticeID, absorbedID, survivorID, c.StaffID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		merged := plan.Merged
		if err := updateClient(r.Context(), c.Tx, survivorID, merged); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		survivorDiff := diffRecords(survivorOnFile, merged)
		survivorDiff["mergedFrom"] = change{From: nil, To: absorbedID}
		survivorDiff["moved"] = change{From: nil, To: moved}
		if err := recordEvent(r.Context(), c.Tx, c.PracticeID, survivorID, eventMerged, survivorDiff, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if strings.TrimSpace(survivorOnFile.Email) != strings.TrimSpace(merged.Email) {
			if _, err := portalinvite.Revoke(r.Context(), c.Tx, survivorID, c.StaffID, portalinvite.RevokedEmailChanged, clock.Now(r.Context()).UTC()); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		// Sealed under the absorbed record's own key, which the merge
		// deliberately leaves standing: ADR-0027's key per Client and
		// ADR-0022's append-only activity table together mean her diffs
		// can never be re-sealed under the survivor's key, so the merged
		// Client carries two audit trails permanently and an erasure has
		// to shred both.
		if err := recordEvent(r.Context(), c.Tx, c.PracticeID, absorbedID, eventAbsorbed, map[string]change{
			"mergedInto": {From: nil, To: survivorID},
			"moved":      {From: nil, To: moved},
		}, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if !finishPortalAccessEnd(w, r, c.Tx, c.PracticeID, c.StaffID, ending) {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return
		}

		w.JSON(http.StatusOK, MergeResponse{Record: merged, MergedFrom: absorbedID, Moved: moved})
	}, staffauth.Client())
}

// isAttachedRecord reports whether clientID is "attached": it has an
// Engagement, an Engagement Request, a portal invitation, or a portal
// account. Messages, Contracts, Plan Instances, Visits and Invoices all
// hang off an engagement_id, so they follow the Engagement and are not a
// separate case. A portal invitation and a portal account are the same
// client_portal_users row at two different stages (invite_token set, or
// identity_uid set), so one EXISTS covers both.
//
// Since #813 this decides a merge's direction rather than whether a
// merge is possible at all -- both records may be attached and the merge
// still runs. It is still the question the direction rule asks: the
// record that carries history is the one worth keeping.
//
// An Engagement ended as 'entered_in_error' does not count, and neither
// does the approved Engagement Request that produced it. That pair is
// the point: an Engagement exists only because a Request was approved
// (00042's engagement_requests_approved_has_engagement), so discounting
// the Engagement alone would leave the Request behind and change
// nothing. "This Engagement should never have existed" (00090) is the
// Practice saying one pregnancy was typed twice, and the record holding
// only that is the one that should be absorbed rather than the one that
// should win.
//
// A refused or withdrawn Request still counts. A decision not to take
// somebody on is real history of a real conversation, not a typo.
func isAttachedRecord(ctx context.Context, tx *sql.Tx, clientID string) (bool, error) {
	var attached bool
	err := tx.QueryRowContext(ctx,
		`SELECT
			EXISTS(
				SELECT 1 FROM engagements
				 WHERE client_id = $1
				   AND ending_reason IS DISTINCT FROM 'entered_in_error'
			)
			OR EXISTS(
				SELECT 1 FROM engagement_requests r
				 WHERE r.client_id = $1
				   AND NOT (
				       r.state = 'approved'
				       AND EXISTS(
				           SELECT 1 FROM engagements e
				            WHERE e.id = r.engagement_id
				              AND e.ending_reason = 'entered_in_error'
				       )
				   )
			)
			OR EXISTS(SELECT 1 FROM client_portal_users WHERE client_id = $1)`,
		clientID,
	).Scan(&attached)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("client: check attached record: %w", err)
	}
	return attached, nil
}

// resolveMergeDirection reports whether the other Client (the one
// FindCollisions found, not the one open for editing) survives. Since
// #813 both records may be attached, so the rule is stated over both
// sides rather than over the other alone: whichever record carries
// history survives, and where the two are alike -- both attached, or
// neither -- the older row survives. Direction never depends on which
// record happens to be open for editing.
func resolveMergeDirection(sourceAttached, otherAttached bool, sourceCreatedAt, otherCreatedAt time.Time) (otherSurvives bool) {
	if otherAttached != sourceAttached {
		return otherAttached
	}
	return otherCreatedAt.Before(sourceCreatedAt)
}

// mergeFacts reads the two facts resolveMergeDirection compares for one
// record.
func mergeFacts(ctx context.Context, tx *sql.Tx, clientID string) (attached bool, createdAt time.Time, err error) {
	attached, err = isAttachedRecord(ctx, tx, clientID)
	if err == nil {
		createdAt, err = clientCreatedAt(ctx, tx, clientID)
	}
	return attached, createdAt, err
}

// clientCreatedAt reads clientID's created_at -- what resolveMergeDirection
// compares when both records are unattached.
func clientCreatedAt(ctx context.Context, tx *sql.Tx, clientID string) (time.Time, error) {
	var createdAt time.Time
	if err := tx.QueryRowContext(ctx, `SELECT created_at FROM clients WHERE id = $1`, clientID).Scan(&createdAt); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- the row was already read by the caller
		return time.Time{}, fmt.Errorf("client: read created_at: %w", err)
	}
	return createdAt, nil
}

// readMergedInto reads clientID's merged_into, nil when she has not been
// absorbed into another record.
func readMergedInto(ctx context.Context, tx *sql.Tx, clientID string) (*string, error) {
	var mergedInto sql.NullString
	if err := tx.QueryRowContext(ctx, `SELECT merged_into FROM clients WHERE id = $1`, clientID).Scan(&mergedInto); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- the row was already read by the caller
		return nil, fmt.Errorf("client: read merged_into: %w", err)
	}
	if !mergedInto.Valid {
		return nil, nil //nolint:nilnil // a nil *string is this function's real, valid "not absorbed" answer, not a swallowed error -- every caller already branches on err first
	}
	return &mergedInto.String, nil
}

// setMergedInto tombstones clientID by pointing it at survivorID, and
// stamps the plaintext audit of the act alongside it -- who did it and
// when, in columns that outlive the shredding of both data keys
// (00112). The three are written in one statement because they must be:
// clients_update's USING clause (00171) admits only a live record, so
// this is the last write app_runtime will ever make to this row, and
// clients_merge_is_dated (00112) refuses a tombstone with no date.
//
// clients_update's own WITH CHECK (00080) re-verifies same-Practice,
// no-chain and not-erased independently -- this is the one write site
// that sets the column, not the one place those rules are enforced.
//
// It runs BEFORE anything moves. The narrowed engagements_freeze_outcome
// trigger (00112) admits a client_id change only where this row already
// says it was absorbed into the destination, so the database verifies a
// merge from a durable tombstone rather than from a caller's word.
func setMergedInto(ctx context.Context, tx *sql.Tx, clientID, survivorID, staffID string, now time.Time) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE clients SET merged_into = $2, merged_at = $3, merged_by_staff_id = $4 WHERE id = $1`,
		clientID, survivorID, now, nullIfEmpty(staffID),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: set merged_into: %w", err)
	}
	return nil
}

// absorbedChainCTE names every record merged into one of $1, directly or
// through a chain, as `absorbed(root, id, depth)` -- depth 1 is a record
// absorbed into root itself. Nothing refuses absorbing B into C while A is
// already merged into B, so a chain is a state the endpoint can produce
// and every reader of the merged set has to walk it.
//
// Shared because its readers must agree on what "her records" means:
// erase.go's absorbedRecordIDs decides which tombstones an erasure
// destroys, and detail.go's listMergedRecords decides which ones the
// screen names. A record in one set and not the other is either a
// history the screen hides or a name an erasure leaves standing. They
// order the result differently -- erasure walks outward so each
// redaction admits the next, the screen shows oldest merge first -- so
// the ORDER BY stays at each call site.
const absorbedChainCTE = `WITH RECURSIVE absorbed AS (
		     SELECT merged_into AS root, id, 1 AS depth FROM clients WHERE merged_into = ANY($1::uuid[])
		     UNION ALL
		     SELECT a.root, c.id, a.depth + 1 FROM clients c JOIN absorbed a ON c.merged_into = a.id
		 )
		 `

// AbsorbedQuery is what AbsorbedRecords runs, exported so its plan can be checked.
const AbsorbedQuery = absorbedChainCTE + `SELECT root::text, id::text FROM absorbed`

// AbsorbedRecords is, for each of clientIDs, the records merged into it.
func AbsorbedRecords(ctx context.Context, tx *sql.Tx, clientIDs []string) (map[string][]string, error) {
	rows, err := tx.QueryContext(ctx, AbsorbedQuery, clientIDs)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read absorbed records: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := map[string][]string{}
	for rows.Next() {
		var root, id string
		if err := rows.Scan(&root, &id); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan absorbed record: %w", err)
		}
		out[root] = append(out[root], id)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate absorbed records: %w", err)
	}
	return out, nil
}

// movingTables is the tables whose client_id a merge re-points, read by the
// merge and by its preview. client_portal_users moves too, through its own
// door below.
func movingTables() []string {
	var out []string
	for _, d := range DataTables() {
		if d.Moves && d.Name != portalUsers {
			out = append(out, d.Name)
		}
	}
	return out
}

// of is the count a moving table adds to.
func (m *movedCounts) of(table string) *int {
	return map[string]*int{
		"engagements":             &m.Engagements,
		"engagement_requests":     &m.EngagementRequests,
		"consultation_requests":   &m.ConsultationRequests,
		"client_notes":            &m.Notes,
		"telehealth_consents":     &m.TelehealthConsents,
		"written_recommendations": &m.WrittenRecommendations,
	}[table]
}

// movedCounts is what a merge moved off the absorbed record, by table.
// It is the survivor's activity diff's honest account of the act -- a
// count, never a value -- and it is what the endpoint's own response
// says changed hands.
type movedCounts struct {
	Engagements        int `json:"engagements"`
	EngagementRequests int `json:"engagementRequests"`
	// ConsultationRequests counts the requests that were added as the
	// absorbed record (#3177), now the survivor's.
	ConsultationRequests int `json:"consultationRequests"`
	PortalAccounts       int `json:"portalAccounts"`
	// RevokedInvitations counts pending invitations the merge revoked
	// rather than moved -- a different act from the three above, and
	// counted separately so the diff never reads as though an invitation
	// changed hands.
	RevokedInvitations int `json:"revokedInvitations"`
	// Notes counts the Staff-only notes that follow the woman to the
	// surviving record (#2754): both records' notes are kept.
	Notes                  int `json:"notes"`
	TelehealthConsents     int `json:"telehealthConsents"`
	WrittenRecommendations int `json:"writtenRecommendations"`
}

// moveAttachments re-points everything that follows the woman from the
// absorbed record onto the survivor. Called only after setMergedInto,
// because the trigger and the definer function both read that tombstone
// as their precondition.
//
// The portal move is checked against what was there to move, and the
// merge is refused outright when the two disagree. Under RLS a write
// that matches nothing succeeds and reports nothing, so a silent zero is
// the failure mode this whole function is written against -- and for
// client_portal_users it is not hypothetical: no Staff-facing UPDATE
// policy admits an accepted row at all, so a plain UPDATE there would
// move nothing and look exactly like a Client who had no portal account.
//
// The engagement and request moves are counted but not checked, and the
// difference is not an oversight. Zero is a legal answer for both -- a
// record whose only attachment is a portal account has neither -- so
// there is no expected number to compare against, and their own policies
// are plain practice_id comparisons that this transaction already
// satisfies. What could refuse them is the narrowed trigger, and that
// raises rather than matching zero rows.
func moveAttachments(ctx context.Context, tx *sql.Tx, practiceID, absorbedID, survivorID, staffID string) (movedCounts, error) {
	var moved movedCounts

	for _, table := range movingTables() {
		n, err := moveRows(ctx, tx, "UPDATE "+table+" SET client_id = $2 WHERE client_id = $1", absorbedID, survivorID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests -- the narrowed trigger's own refusal is covered by TestEngagementFreezeStillRefusesAnUntombstonedMove, and the pending-Request collision is refused before this runs
			return movedCounts{}, err
		}
		*moved.of(table) = n
	}

	// A pending invitation is revoked rather than moved. It is
	// re-sendable, moving one would collide with
	// client_portal_users_one_open_invite_per_client (00168) whenever the
	// survivor holds her own, and the address it was sent to may not even
	// be the address the fold kept. portalinvite.Revoke records who and
	// when on the row, and stops any send still queued for it.
	revoked, err := portalinvite.Revoke(ctx, tx, absorbedID, staffID, portalinvite.RevokedRecordMerged, clock.Now(ctx).UTC())
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return movedCounts{}, fmt.Errorf("client: revoke absorbed record's pending invite: %w", err)
	}
	moved.RevokedInvitations = revoked

	// Counted before the move, so the move has something to be wrong
	// about. Read through the caller's own RLS, which admits the absorbed
	// record's rows for SELECT even though no policy admits them for
	// UPDATE -- that asymmetry is exactly why the move needs a door and
	// the count does not.
	var expected int
	if err := tx.QueryRowContext(ctx,
		`SELECT count(*) FROM client_portal_users WHERE client_id = $1 AND identity_uid IS NOT NULL`,
		absorbedID,
	).Scan(&expected); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return movedCounts{}, fmt.Errorf("client: count portal links: %w", err)
	}

	// The accepted rows, through 00112's SECURITY DEFINER door. It
	// returns its own row count, and refuses outright unless the
	// tombstone above already names this survivor.
	var links int
	if err := tx.QueryRowContext(ctx,
		`SELECT merge_client_portal_links($1, $2)`, absorbedID, survivorID,
	).Scan(&links); err != nil {
		// coverage:ignore reason: the function's own refusal needs a caller that moves portal links without writing the tombstone first, which MergeHandler's ordering makes unreachable -- the refusal itself is covered directly in merge_moves_test.go
		return movedCounts{}, fmt.Errorf("client: move portal links: %w", err)
	}
	if links != expected {
		// coverage:ignore reason: needs the definer function to move a different number of rows than the caller just counted in the same transaction, which no reachable state produces -- this is the guard that would catch a future policy change silently breaking the move
		return movedCounts{}, fmt.Errorf("client: moved %d portal links, expected %d", links, expected)
	}
	moved.PortalAccounts = links

	ended, err := supportperson.EndForMerge(ctx, tx, survivorID, clock.Now(ctx).UTC())
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return movedCounts{}, fmt.Errorf("client: end support people the merge made the same person: %w", err)
	}
	for _, person := range ended {
		if err := activity.RecordOnEngagement(ctx, tx, practiceID, person.EngagementID, activity.StaffActor(staffID), activity.ActionSupportPersonRemoved, nil,
			activity.About(activity.DiffKeySupportPersonID, person.ID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return movedCounts{}, fmt.Errorf("client: record support person removed: %w", err)
		}
	}

	return moved, nil
}

// moveRows runs one of the merge's UPDATEs and reports how many rows it
// touched, so a caller can tell a move that had nothing to do from a
// move a policy refused in silence.
func moveRows(ctx context.Context, tx *sql.Tx, query string, args ...any) (int, error) {
	res, err := tx.ExecContext(ctx, query, args...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, fmt.Errorf("client: move rows: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		// coverage:ignore reason: lib/pq always reports RowsAffected, not exercised by unit tests
		return 0, fmt.Errorf("client: count moved rows: %w", err)
	}
	return int(n), nil
}

// pendingRequestKindCollision names a kind for which both records hold a
// pending Engagement Request. engagement_requests_one_pending (00042) is
// a unique index on (client_id, kind) where state = 'pending', so moving
// one onto the other would raise a constraint violation the caller could
// only report as a 500. Asked before anything is written, so the merge
// is refused in words instead.
func pendingRequestKindCollision(ctx context.Context, tx *sql.Tx, a, b string) (string, error) {
	var kind sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT ra.kind::text
		   FROM engagement_requests ra
		   JOIN engagement_requests rb ON rb.kind = ra.kind AND rb.state = 'pending'
		  WHERE ra.client_id = $1 AND ra.state = 'pending' AND rb.client_id = $2
		  LIMIT 1`,
		a, b,
	).Scan(&kind)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("client: check pending request collision: %w", err)
	}
	return kind.String, nil
}

// fold is the merge value rule ADR-0040's 2026-12-11 amendment names: the
// kept record's non-blank value stays, and the absorbed record's value
// only fills a blank. The absorbed record's differing value is not copied
// anywhere; its own row and sealed Activity keep it.
func fold(absorbed, survivor Record) Record {
	pick := func(kept, joined string) string {
		if strings.TrimSpace(kept) != "" {
			return kept
		}
		return joined
	}
	return Record{
		ID:                survivor.ID,
		GivenName:         pick(survivor.GivenName, absorbed.GivenName),
		FamilyName:        pick(survivor.FamilyName, absorbed.FamilyName),
		PreferredName:     pick(survivor.PreferredName, absorbed.PreferredName),
		Email:             pick(survivor.Email, absorbed.Email),
		Phone:             pick(survivor.Phone, absorbed.Phone),
		AddressLine1:      pick(survivor.AddressLine1, absorbed.AddressLine1),
		AddressLine2:      pick(survivor.AddressLine2, absorbed.AddressLine2),
		AddressLocality:   pick(survivor.AddressLocality, absorbed.AddressLocality),
		AddressRegion:     pick(survivor.AddressRegion, absorbed.AddressRegion),
		AddressPostalCode: pick(survivor.AddressPostalCode, absorbed.AddressPostalCode),
		DateOfBirth:       pick(survivor.DateOfBirth, absorbed.DateOfBirth),
		FieldValues:       mergeFieldValues(survivor.FieldValues, absorbed.FieldValues),
	}
}

// mergeFieldValues keeps survivor's Practice-defined answers and fills a
// blank or absent one from absorbed. An answer is blank when it is null,
// an empty or whitespace string, or an empty list. A field this Practice
// asks today does not erase one it asked last year: a key only the
// survivor holds stays.
func mergeFieldValues(survivor, absorbed jsontext.Value) jsontext.Value {
	merged := map[string]jsontext.Value{}
	_ = json.Unmarshal(survivor, &merged)
	var absorbedValues map[string]jsontext.Value
	_ = json.Unmarshal(absorbed, &absorbedValues)
	for id, value := range absorbedValues {
		if isBlankAnswer(merged[id]) {
			merged[id] = value
		}
	}
	out, err := json.Marshal(merged)
	if err != nil {
		// coverage:ignore reason: a map of string to jsontext.Value always marshals cleanly, not exercised by unit tests
		return []byte("{}")
	}
	return out
}

func isBlankAnswer(v jsontext.Value) bool {
	var s string
	if json.Unmarshal(v, &s) == nil {
		return strings.TrimSpace(s) == ""
	}
	var list []jsontext.Value
	if json.Unmarshal(v, &list) == nil {
		return len(list) == 0
	}
	return len(v) == 0 || string(v) == "null"
}

func requireMergeSource(w http.ResponseWriter, r *http.Request, c staffauth.Call) (Record, bool) {
	sourceOnFile, ok := requireRecord(w, r, c, c.ClientID)
	if !ok {
		return Record{}, false
	}
	if !clientstanding.ActMerge.Require(w, r, c.Tx, c.ClientID) {
		return Record{}, false
	}
	return sourceOnFile, true
}

func planMergeWith(w http.ResponseWriter, r *http.Request, c staffauth.Call, otherID string, draft, sourceOnFile Record) (mergePlan, bool) {
	if otherID == c.ClientID {
		apierr.WriteError(w, "A Client record can't be joined with itself.", http.StatusConflict)
		return mergePlan{}, false
	}
	if !staffauth.RequireClientAccess(w, r, c.Tx, c.Reader, otherID) {
		return mergePlan{}, false
	}
	otherOnFile, ok := requireRecord(w, r, c, otherID)
	if !ok {
		return mergePlan{}, false
	}
	if !clientstanding.ActMergeInto.Require(w, r, c.Tx, otherID) {
		return mergePlan{}, false
	}
	if !c.Reader.IsOwnerOrAdmin() {
		collides, err := collidesWith(r.Context(), c.Tx, c.PracticeID, draft, c.ClientID, otherID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return mergePlan{}, false
		}
		if !collides {
			apierr.WriteError(w, msgMergeNeedsOwnerOrAdmin, http.StatusForbidden)
			return mergePlan{}, false
		}
	}
	plan, err := planMerge(r.Context(), c.Tx, c.ClientID, otherID, draft, sourceOnFile, otherOnFile)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return mergePlan{}, false
	}
	return plan, true
}
