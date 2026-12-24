package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"maps"
	"slices"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clientkey"
	"doula-cloud/api/internal/engagement"
)

// MsgClientErased refuses an act on a Claim whose Client was erased with
// nothing held for that Claim.
const MsgClientErased = "This Client's details have been erased, so nothing more about this Claim can go to the payer"

var errClientErased = errors.New("claim: the Client was erased and nothing is held for this Claim")

const (
	diffHeldValues    = "heldValues"
	diffReason        = "reason"
	diffReasonNotKept = "reasonNotKept"
	diffField         = "field"
	diffFileErased    = "fileErased"
	diffAnswerFileIDs = "answerFileIds"
)

// clearKeys are the only parts of an entry written in the clear. The rest can
// name the Client: a reason someone typed, the clearinghouse's words.
var clearKeys = []string{
	diffClaimID, diffVersionID, diffLineID, diffFileID, diffFile, diffVersion, diffFrequency, diffLineCount, diffField, diffFileErased, diffHeldValues, diffAnswerFileIDs,
}

func recordFact(ctx context.Context, tx *sql.Tx, practiceID, engagementID string, actor activity.Actor, action activity.EngagementAction, diff map[string]any) error {
	sealed := maps.Clone(diff)
	delete(sealed, diffHeldValues)
	delete(sealed, diffFileErased)
	err := engagement.RecordSealedFact(ctx, tx, practiceID, engagementID, actor, action, sealed)
	if !errors.Is(err, clientkey.ErrNoKey) {
		return wrap(err)
	}
	plain := map[string]any{"clientErased": true}
	for _, key := range clearKeys {
		if value, ok := diff[key]; ok {
			plain[key] = value
		}
	}
	if _, ok := diff[diffReason]; ok {
		plain[diffReasonNotKept] = true
	}
	encoded, err := json.Marshal(plain)
	if err != nil {
		// coverage:ignore reason: a map of strings, ints and bools always marshals
		return wrap(err)
	}
	return wrap(activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, actor, action, encoded))
}

// reach is whether a Claim can still be put to its payer: held is one that
// goes with the values an Erasure held, closed one whose Client was erased
// with nothing held for it.
type reach struct{ held, closed bool }

func reachOf(ctx context.Context, tx *sql.Tx, claimID string) (reach, error) {
	erased, held, err := client.ClaimHeld(ctx, tx, claimID)
	return reach{held: held, closed: erased && !held}, wrap(err)
}

func closeErased(st Standing, in statusInput) Standing {
	if st.State == StateNotSent && st.Action != nil {
		label := labelCannotSend
		if in.versionStatus == StatusDraft {
			label = labelCannotSendYet
		}
		return cannotSend(st, label, MsgClientErased+".", nil)
	}
	if st.Action != nil || st.CanVoid || st.CanRecordAnswer {
		st.Reason = strings.TrimSpace(st.Reason + " " + MsgClientErased + ".")
	}
	st.Action, st.Deadline, st.PaperAnswer = nil, nil, nil
	st.CanVoid, st.CanRecordAnswer, st.CanCheckStatus = false, false, false
	if st.Review != nil {
		st.Review.CanRecordRequest, st.Review.CanRecordAnswer = false, false
	}
	return st
}

// unconfirmedDates is the dates of service whose coverage was never confirmed.
// An erased Client's Claim is not checked again: it has been with the payer,
// and a check would ask about the person anew and store the answer.
func unconfirmedDates(view View) []string {
	return serviceDates(slices.DeleteFunc(slices.Clone(view.Lines), func(l Line) bool {
		return !slices.ContainsFunc(view.Problems, func(p Problem) bool { return p.Code == CodePayerNotConfirmed && p.LineID == l.LineID })
	}))
}
