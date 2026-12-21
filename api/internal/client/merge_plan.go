package client

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"strings"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/staffauth"
)

const msgMergeNeedsOwnerOrAdmin = "Only an Owner or an Admin can join two records that share no name, email address, phone number or date of birth. Ask one of them to join these."

type mergePlan struct {
	SurvivorID, AbsorbedID string
	OpenIsSurvivor         bool
	SurvivorOnFile         Record
	Absorbed               Record
	Merged                 Record
	PendingKind            string
}

func planMerge(ctx context.Context, tx *sql.Tx, sourceID, otherID string, sourceTyped, sourceOnFile, otherOnFile Record) (mergePlan, error) {
	sourceAttached, sourceCreatedAt, err := mergeFacts(ctx, tx, sourceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return mergePlan{}, err
	}
	otherAttached, otherCreatedAt, err := mergeFacts(ctx, tx, otherID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return mergePlan{}, err
	}

	var plan mergePlan
	var survivorTyped Record
	if resolveMergeDirection(sourceAttached, otherAttached, sourceCreatedAt, otherCreatedAt) {
		plan.SurvivorID, plan.AbsorbedID = otherID, sourceID
		survivorTyped, plan.SurvivorOnFile, plan.Absorbed = otherOnFile, otherOnFile, sourceTyped
	} else {
		plan.SurvivorID, plan.AbsorbedID, plan.OpenIsSurvivor = sourceID, otherID, true
		survivorTyped, plan.SurvivorOnFile, plan.Absorbed = sourceTyped, sourceOnFile, otherOnFile
	}
	plan.Merged = fold(plan.Absorbed, survivorTyped)
	plan.Merged.ID = plan.SurvivorID

	plan.PendingKind, err = pendingRequestKindCollision(ctx, tx, plan.AbsorbedID, plan.SurvivorID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return mergePlan{}, err
	}
	return plan, nil
}

func collidesWith(ctx context.Context, tx *sql.Tx, practiceID string, typed Record, excludeID, otherID string) (bool, error) {
	collisions, err := FindCollisions(ctx, tx, practiceID, typed.GivenName, typed.FamilyName, typed.DateOfBirth, typed.Email, typed.Phone, excludeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, err
	}
	for _, col := range collisions {
		if col.ID == otherID {
			return true, nil
		}
	}
	return false, nil
}

// MergeOrigin names which of the two records a merged value comes from.
type MergeOrigin string

// The two records a merge folds: the one that is joined into the other, and the one that is kept.
const (
	MergeFromJoined MergeOrigin = "joined"
	MergeFromKept   MergeOrigin = "kept"
)

// MergeFact is one fact of the record a merge leaves, and which record it comes from.
type MergeFact struct {
	Key   string      `json:"key"`
	Value string      `json:"value"`
	From  MergeOrigin `json:"from,omitempty"`
}

// MergeQuestion is one Practice question of the record a merge leaves.
type MergeQuestion struct {
	FieldID string         `json:"fieldId"`
	Label   string         `json:"label"`
	Value   jsontext.Value `json:"value,omitzero"`
	From    MergeOrigin    `json:"from,omitempty"`
}

// MergePreview is what a merge would do, read without doing it.
type MergePreview struct {
	KeptClientID         string          `json:"keptClientId"`
	JoinedClientID       string          `json:"joinedClientId"`
	OpenRecordIsKept     bool            `json:"openRecordIsKept"`
	Facts                []MergeFact     `json:"facts"`
	Questions            []MergeQuestion `json:"questions"`
	Moves                movedCounts     `json:"moves"`
	WaitingInviteRevoked bool            `json:"waitingInviteRevoked"`
	PendingRequestKind   string          `json:"pendingRequestKind,omitempty"`
}

// MergePreviewHandler reads what merging the open record with ?other would do, by the same plan the merge uses.
func MergePreviewHandler() apierr.Endpoint[MergePreview] {
	return staffauth.HandlerOf(func(w apierr.Reply[MergePreview], r *http.Request, c staffauth.Call) {
		otherID := r.URL.Query().Get("other")
		if !staffauth.ParseUUID(w, "other", otherID) {
			return
		}
		sourceOnFile, ok := requireMergeSource(w, r, c)
		if !ok {
			return
		}
		plan, ok := planMergeWith(w, r, c, otherID, sourceOnFile, sourceOnFile)
		if !ok {
			return
		}
		preview, err := previewOf(r.Context(), c.Tx, c.PracticeID, plan)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, preview)
	}, staffauth.Client())
}

func previewOf(ctx context.Context, tx *sql.Tx, practiceID string, plan mergePlan) (MergePreview, error) {
	preview := MergePreview{
		KeptClientID:       plan.SurvivorID,
		JoinedClientID:     plan.AbsorbedID,
		OpenRecordIsKept:   plan.OpenIsSurvivor,
		Facts:              mergedFacts(plan),
		PendingRequestKind: plan.PendingKind,
	}

	resolved, err := resolveFields(ctx, tx, practiceID, plan.Merged.FieldValues)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return MergePreview{}, err
	}
	joinedValues, keptValues, mergedValues := map[string]jsontext.Value{}, map[string]jsontext.Value{}, map[string]jsontext.Value{}
	_ = json.Unmarshal(plan.Merged.FieldValues, &mergedValues)
	_ = json.Unmarshal(plan.Absorbed.FieldValues, &joinedValues)
	_ = json.Unmarshal(plan.SurvivorOnFile.FieldValues, &keptValues)
	preview.Questions = []MergeQuestion{}
	for _, f := range resolved {
		q := MergeQuestion{FieldID: f.FieldID, Label: f.Label, Value: f.Value}
		q.From = originOf(string(mergedValues[f.FieldID]), string(joinedValues[f.FieldID]), string(keptValues[f.FieldID]))
		preview.Questions = append(preview.Questions, q)
	}

	if preview.Moves, err = movesOf(ctx, tx, plan.AbsorbedID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return MergePreview{}, err
	}
	keptWaiting, err := hasOpenInvite(ctx, tx, plan.SurvivorID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return MergePreview{}, err
	}
	emailChanges := strings.TrimSpace(plan.SurvivorOnFile.Email) != strings.TrimSpace(plan.Merged.Email)
	preview.WaitingInviteRevoked = preview.Moves.RevokedInvitations > 0 || keptWaiting && emailChanges
	return preview, nil
}

func mergedFacts(plan mergePlan) []MergeFact {
	type fact struct {
		key              string
		joined, survivor string
		merged           string
	}
	a, s, m := plan.Absorbed, plan.SurvivorOnFile, plan.Merged
	facts := []fact{
		{factGivenName, a.GivenName, s.GivenName, m.GivenName},
		{"familyName", a.FamilyName, s.FamilyName, m.FamilyName},
		{"preferredName", a.PreferredName, s.PreferredName, m.PreferredName},
		{factDateOfBirth, a.DateOfBirth, s.DateOfBirth, m.DateOfBirth},
		{"email", a.Email, s.Email, m.Email},
		{"phone", a.Phone, s.Phone, m.Phone},
		{"addressLine1", a.AddressLine1, s.AddressLine1, m.AddressLine1},
		{"addressLine2", a.AddressLine2, s.AddressLine2, m.AddressLine2},
		{"addressLocality", a.AddressLocality, s.AddressLocality, m.AddressLocality},
		{"addressRegion", a.AddressRegion, s.AddressRegion, m.AddressRegion},
		{"addressPostalCode", a.AddressPostalCode, s.AddressPostalCode, m.AddressPostalCode},
	}
	out := make([]MergeFact, len(facts))
	for i, f := range facts {
		out[i] = MergeFact{Key: f.key, Value: f.merged, From: originOf(f.merged, f.joined, f.survivor)}
	}
	return out
}

func originOf(merged, joined, kept string) MergeOrigin {
	merged = strings.TrimSpace(merged)
	switch {
	case merged == "":
		return ""
	case merged == strings.TrimSpace(kept):
		return MergeFromKept
	case merged == strings.TrimSpace(joined):
		return MergeFromJoined
	}
	// coverage:ignore reason: the merged value is always one of the two inputs, since the merge folds them; the empty answer keeps a future third source honest
	return ""
}

func movesOf(ctx context.Context, tx *sql.Tx, absorbedID string) (movedCounts, error) {
	var moves movedCounts
	err := tx.QueryRowContext(ctx,
		`SELECT (SELECT count(*) FROM engagements WHERE client_id = $1),
		        (SELECT count(*) FROM engagement_requests WHERE client_id = $1),
		        (SELECT count(*) FROM client_portal_users WHERE client_id = $1 AND identity_uid IS NOT NULL),
		        (SELECT count(*) FROM client_portal_users WHERE client_id = $1 AND state = ANY($2::portal_access_state[])),
		        (SELECT count(*) FROM client_notes WHERE client_id = $1),
		        (SELECT count(*) FROM consultation_requests WHERE client_id = $1)`,
		absorbedID, portalinvite.TransitionRevoke.FromStates(),
	).Scan(&moves.Engagements, &moves.EngagementRequests, &moves.PortalAccounts, &moves.RevokedInvitations, &moves.Notes, &moves.ConsultationRequests)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return movedCounts{}, fmt.Errorf("client: count merge moves: %w", err)
	}
	return moves, nil
}

func hasOpenInvite(ctx context.Context, tx *sql.Tx, clientID string) (bool, error) {
	var open bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM client_portal_users WHERE client_id = $1 AND state = ANY($2::portal_access_state[]))`,
		clientID, portalinvite.TransitionRevoke.FromStates(),
	).Scan(&open)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("client: check open invite: %w", err)
	}
	return open, nil
}
