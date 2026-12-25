package opsapi

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"reflect"
	"time"

	"doula-cloud/api/internal/legal"
)

// LogAction is an operator act's action, as operator_acts.action stores it.
type LogAction string

const (
	ActSignIn                  LogAction = "sign_in"
	ActSignOut                 LogAction = "sign_out"
	ActStepUpRefused           LogAction = "step_up_refused"
	ActRefund                  LogAction = "refund"
	ActFoundingGrant           LogAction = "founding_grant"
	ActSecondFactorCleared     LogAction = "second_factor_cleared"
	ActOwnerContactRead        LogAction = "owner_contact_read"
	ActFeedbackRead            LogAction = "feedback_read"
	ActSignupAddressAdded      LogAction = "signup_address_added"
	ActSignupGateOpened        LogAction = "signup_gate_opened"
	ActLegalVersionPublished   LogAction = "legal_version_published"
	ActStaffLookup             LogAction = "staff_lookup"
	ActMarkedForTesting        LogAction = "practice_marked_for_testing"
	ActUnmarkedForTesting      LogAction = "practice_unmarked_for_testing"
	ActDeletionRequested       LogAction = "practice_deletion_requested"
	ActCostLineRecorded        LogAction = "cost_line_recorded"
	ActClearinghouseNoticeSent LogAction = "clearinghouse_notice_sent"
	ActFlagEveryoneChanged     LogAction = "flag_everyone_changed"
	ActFlagPracticeChanged     LogAction = "flag_practice_changed"
	ActFlagSegmentChanged      LogAction = "flag_segment_changed"
	ActSegmentCreated          LogAction = "segment_created"
	ActSegmentRenamed          LogAction = "segment_renamed"
	ActSegmentPracticeChanged  LogAction = "segment_practice_changed"
	ActSegmentDeleted          LogAction = "segment_deleted"
	ActConnectorKeyMade        LogAction = "connector_key_made"
	ActConnectorKeyTurnedOff   LogAction = "connector_key_turned_off"
	ActQuestionMarked          LogAction = "question_marked"
	ActQuestionUnmarked        LogAction = "question_unmarked"
	ActQuestionDeleted         LogAction = "question_deleted"
	ActOutboxRowRequeued       LogAction = "outbox_row_requeued"
	ActPasskeyAdded            LogAction = "passkey_added"
	ActPasskeyRemoved          LogAction = "passkey_removed"
)

// SubjectKind is what an operator act's subject is.
type SubjectKind string

const (
	SubjectPractice SubjectKind = "practice"
	SubjectStaff    SubjectKind = "staff"
	SubjectFeedback SubjectKind = "feedback"
	SubjectQuestion SubjectKind = "question"
)

// StepUpRefusalReason is why a step-up, by a code or a passkey, was refused.
type StepUpRefusalReason string

const (
	RefusedNoSignIn      StepUpRefusalReason = "no_sign_in"
	RefusedNotVerified   StepUpRefusalReason = "not_verified"
	RefusedOtherOperator StepUpRefusalReason = "other_operator"
	RefusedNoCode        StepUpRefusalReason = "no_authenticator_code"
	RefusedStaleSignIn   StepUpRefusalReason = "stale_sign_in"
	RefusedPasskey       StepUpRefusalReason = "passkey_not_verified"
)

// ContactList is the list whose Owners' contacts an operator read.
type ContactList string

const (
	ContactListPractices ContactList = "practices"
	ContactListDeleted   ContactList = "deleted"
)

// ActDetails is what an act writes into operator_acts.details. Each act has a
// type of its own, so the shape written is the shape the log declares for it.
type ActDetails interface {
	Action() LogAction
}

// SignInDetails names the passkey signed in with, and is empty for a sign-in
// with the password and an authenticator code.
type SignInDetails struct {
	Passkey string `json:"passkey,omitzero"`
}

type SignOutDetails struct{}

type FeedbackReadDetails struct{}

type StepUpRefusedDetails struct {
	Reason StepUpRefusalReason `json:"reason"`
}

type RefundDetails struct {
	RequestKey         string `json:"requestKey"`
	RequestedByStaffID string `json:"requestedByStaffId"`
	RequestedOn        string `json:"requestedOn"`
	Credits            int    `json:"credits"`
	AmountCents        int64  `json:"amountCents"`
	TaxCents           int64  `json:"taxCents"`
	// RequestedBy is read, never stored: the log names the Staff member its
	// RequestedByStaffID points at.
	RequestedBy *LogOwner `json:"requestedBy,omitzero"`
}

type FoundingGrantDetails struct {
	StaffCount int    `json:"staffCount"`
	Credits    int    `json:"credits"`
	RequestKey string `json:"requestKey"`
}

type SecondFactorClearedDetails struct {
	RequestKey string `json:"requestKey"`
}

type OwnerContactReadDetails struct {
	List        ContactList `json:"list"`
	PracticeIDs []string    `json:"practiceIds"`
}

type SignupAddressAddedDetails struct {
	Address    string `json:"address"`
	ForTesting bool   `json:"forTesting"`
	RequestKey string `json:"requestKey"`
}

type SignupGateOpenedDetails struct {
	RequestKey string `json:"requestKey"`
}

type LegalVersionPublishedDetails struct {
	RequestKey string            `json:"requestKey"`
	Document   legal.DocumentKey `json:"document"`
	Version    string            `json:"version"`
	Material   bool              `json:"material"`
}

type StaffLookupDetails struct {
	Email    string   `json:"email"`
	StaffIDs []string `json:"staffIds"`
}

type MarkedForTestingDetails struct {
	RequestKey string `json:"requestKey"`
}

type UnmarkedForTestingDetails struct {
	RequestKey string `json:"requestKey"`
}

type DeletionRequestedDetails struct {
	RequestKey string    `json:"requestKey"`
	FinalizeAt time.Time `json:"finalizeAt"`
}

type CostLineRecordedDetails struct {
	RequestKey  string   `json:"requestKey"`
	Month       string   `json:"month"`
	Vendor      string   `json:"vendor"`
	Kind        CostKind `json:"kind"`
	AmountCents int64    `json:"amountCents"`
}

type ClearinghouseNoticeSentDetails struct {
	RequestKey string        `json:"requestKey"`
	NoticeID   string        `json:"noticeId"`
	Change     ConsentChange `json:"change"`
}

func (SignInDetails) Action() LogAction                  { return ActSignIn }
func (SignOutDetails) Action() LogAction                 { return ActSignOut }
func (FeedbackReadDetails) Action() LogAction            { return ActFeedbackRead }
func (StepUpRefusedDetails) Action() LogAction           { return ActStepUpRefused }
func (RefundDetails) Action() LogAction                  { return ActRefund }
func (FoundingGrantDetails) Action() LogAction           { return ActFoundingGrant }
func (SecondFactorClearedDetails) Action() LogAction     { return ActSecondFactorCleared }
func (OwnerContactReadDetails) Action() LogAction        { return ActOwnerContactRead }
func (SignupAddressAddedDetails) Action() LogAction      { return ActSignupAddressAdded }
func (SignupGateOpenedDetails) Action() LogAction        { return ActSignupGateOpened }
func (LegalVersionPublishedDetails) Action() LogAction   { return ActLegalVersionPublished }
func (StaffLookupDetails) Action() LogAction             { return ActStaffLookup }
func (MarkedForTestingDetails) Action() LogAction        { return ActMarkedForTesting }
func (UnmarkedForTestingDetails) Action() LogAction      { return ActUnmarkedForTesting }
func (DeletionRequestedDetails) Action() LogAction       { return ActDeletionRequested }
func (CostLineRecordedDetails) Action() LogAction        { return ActCostLineRecorded }
func (ClearinghouseNoticeSentDetails) Action() LogAction { return ActClearinghouseNoticeSent }

// ActVariants has one value of every act's details type: the log row is the
// union of them, discriminated by Action.
func ActVariants() []ActDetails {
	return []ActDetails{
		SignInDetails{}, SignOutDetails{}, FeedbackReadDetails{}, StepUpRefusedDetails{},
		RefundDetails{}, FoundingGrantDetails{}, SecondFactorClearedDetails{},
		OwnerContactReadDetails{}, SignupAddressAddedDetails{}, SignupGateOpenedDetails{},
		LegalVersionPublishedDetails{}, StaffLookupDetails{}, MarkedForTestingDetails{},
		UnmarkedForTestingDetails{}, DeletionRequestedDetails{}, CostLineRecordedDetails{},
		ClearinghouseNoticeSentDetails{}, FlagEveryoneChangedDetails{}, FlagPracticeChangedDetails{},
		FlagSegmentChangedDetails{}, SegmentCreatedDetails{}, SegmentRenamedDetails{},
		SegmentPracticeChangedDetails{}, SegmentDeletedDetails{},
		ConnectorKeyMadeDetails{}, ConnectorKeyTurnedOffDetails{},
		QuestionMarkedDetails{}, QuestionUnmarkedDetails{}, QuestionDeletedDetails{},
		OutboxRowRequeuedDetails{},
		PasskeyAddedDetails{}, PasskeyRemovedDetails{},
	}
}

// DecodeDetails reads stored details as the type its action writes.
func DecodeDetails(action LogAction, raw jsontext.Value) (ActDetails, error) {
	for _, variant := range ActVariants() {
		if variant.Action() != action {
			continue
		}
		target := reflect.New(reflect.TypeOf(variant))
		if err := json.Unmarshal(raw, target.Interface()); err != nil {
			return nil, fmt.Errorf("decode %s details: %w", action, err)
		}
		return target.Elem().Interface().(ActDetails), nil //nolint:forcetypeassert // the target is a variant's own type
	}
	return nil, fmt.Errorf("decode details: no act is named %q", action)
}
