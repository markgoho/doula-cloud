package activity

import "slices"

// SubjectEngagement is the subject_kind every Engagement-scoped write site
// in this ticket (#476) uses -- Contract, Visit, Plan Instance, Offer,
// Invoice/Payment and portal-invite actions all name subject_id =
// engagement_id rather than their own record's id. A per-child
// subject_kind ('contract', 'offer', ...) was considered and rejected:
// the read AC is "an Engagement's entries", and the only index
// (activity_subject) is a (subject_kind, subject_id) prefix, so a single
// subject keeps that read to one indexed range scan with one cursor.
// The record an event is really about (a Contract id, an Offer id, ...)
// still lives in Diff, for a reader that needs it.
const SubjectEngagement = "engagement"

// ClientAction is one of the fixed action strings a write site records
// against SubjectClient. Only #619's own action is named here so far --
// client/events.go's created/updated/erased are that package's own
// eventType, sealed diffs and all (ADR-0027), and are not in this
// vocabulary.
type ClientAction string

// ActionPortalSignInAddressChanged records a Client moving her Portal
// Account's sign-in address to a mailbox she has just proved she reads
// (#619, ADR-0026). Always a ClientActor: it is hers to change, and no
// Staff path reaches it.
//
// Its diff is deliberately empty. ADR-0015 makes the sign-in address her
// login, not the Practice's contact detail -- writing either the old or
// the new address into a ledger the Practice reads would put her private
// login in front of it for the first time. The row answers "who did it
// and when", which is what CLAUDE.md's audit-trail expectation asks of
// it; the address itself is on portal_accounts, where it belongs.
const ActionPortalSignInAddressChanged ClientAction = "portal_sign_in_address_changed"

// ActionPortalSessionsEnded records a Client signing herself out of
// every device from inside the portal (#618, ADR-0026). Always a
// ClientActor: it is her own "sign out everywhere", not Staff's
// administrative revoke (staffauth.EndSessionsHandler, which records
// against "membership" instead). No diff: like the address change
// above, there is nothing to say but who did it and when.
const ActionPortalSessionsEnded ClientAction = "portal_sessions_ended"

// SubjectClient is the subject_kind client/events.go's recordEvent writes
// every create/update/erase event against (subject_id = client_id).
// Exported for the same reason SubjectEngagement is: a caller building a
// read-side query or gate rule (activitygate's client Rule) imports this
// rather than repeating the literal, so the write side and any read side
// can't drift apart.
const SubjectClient = "client"

// SubjectPractice is the subject_kind a write site records against a
// Practice's own id, rather than a record inside it: staffauth's
// PutMFARequiredHandler (the "require MFA for all staff" switch),
// export.Handler (#288's whole-Practice export), practicedeletion's
// initiate/restore/finalize, and payments', practicerate's,
// practicetimezone's and oncall's own settings writes (billing mode,
// payment terms, the Connect nudge, the Owner's return from Stripe's
// form (#1812), the rate card, the timezone, the
// on-call settings), and staffauth's second-factor act seam (#1532's
// refusal of one of the five acts) and its signup (#1547's terms_accepted,
// the Practice's agreement to the Terms of Service and the Privacy
// Policy) and staffinvitation.Record (a Staff Invitation sent, sent
// again or withdrawn) all write against it. Exported for the same reason
// SubjectClient is -- a second write site is exactly the drift this
// prevents.
const SubjectPractice = "practice"

// PracticeAction is one of the fixed action strings a write site records
// against SubjectPractice. Until #2006 each write site declared its own
// unexported constant, and the two MFA-required actions were bare
// literals, so "every Practice event" was a set no reader could see. The
// staff activity ledger now gives every action its own words, and
// app/src/lib/activityPhrases.usage.spec.ts reads this file to check it
// holds one for each -- so the vocabulary is named here, once, and each
// write site's own constant points at it.
type PracticeAction string

// The whole Practice vocabulary.
const (
	ActionStripeConnectFormReturned     PracticeAction = "stripe_connect_form_returned"
	ActionStripeConnectNudgeRequested   PracticeAction = "stripe_connect_nudge_requested"
	ActionPaymentTermsChanged           PracticeAction = "payment_terms_changed"
	ActionBillingModeChanged            PracticeAction = "billing_mode_changed"
	ActionPracticeRateChanged           PracticeAction = "practice_rate_changed"
	ActionPracticeNameChanged           PracticeAction = "practice_name_changed"
	ActionPracticeTimezoneChanged       PracticeAction = "practice_timezone_changed"
	ActionPracticeOnCallChanged         PracticeAction = "practice_on_call_changed"
	ActionPracticeBillingDetailsChanged PracticeAction = "practice_billing_details_changed"
	ActionPracticeClaimChargesChanged   PracticeAction = "practice_claim_charges_changed"
	ActionPracticeUrgentCallsChanged    PracticeAction = "practice_urgent_calls_changed"
	ActionPracticeDataExported          PracticeAction = "practice_data_exported"
	ActionInvoicesExported              PracticeAction = "invoices_exported"
	ActionClientsExported               PracticeAction = "clients_exported"
	ActionContractsExported             PracticeAction = "contracts_exported"
	ActionPracticeDeletionRequested     PracticeAction = "practice_deletion_requested"
	ActionPracticeDeletionRestored      PracticeAction = "practice_deletion_restored"
	ActionPracticeDeletionFinalized     PracticeAction = "practice_deletion_finalized"
	ActionTermsAccepted                 PracticeAction = "terms_accepted"
	ActionSecondFactorRefused           PracticeAction = "second_factor_refused"
	ActionMFARequiredEnabled            PracticeAction = "mfa_required_enabled"
	ActionMFARequiredDisabled           PracticeAction = "mfa_required_disabled"
	ActionWelcomeCreditsEmailSent       PracticeAction = "welcome_credits_email_sent"
	// ActionCreditsRefunded is a Platform operator's refund of purchased
	// Credits, from ops (#2481) -- diff credits, amountCents, taxCents.
	ActionCreditsRefunded PracticeAction = "credits_refunded"
	// ActionFoundingGrantIssued is a Platform operator's founding grant,
	// from ops (#2482) -- diff staffCount, credits.
	ActionFoundingGrantIssued PracticeAction = "founding_grant_issued"
	// ActionStaffInvited, ActionStaffInvitationResent,
	// ActionStaffInvitationChanged and
	// ActionStaffInvitationRevoked are a Staff Invitation's own moves
	// (staffinvitation.Transitions): sent, sent again, changed,
	// withdrawn -- diff invitationId, plus roles, employmentType and
	// expiresAt on a send, and the from and to of the half that moved on a
	// change.
	// Accepting one writes the Membership's 'joined' row instead.
	ActionStaffInvited           PracticeAction = "staff_invited"
	ActionStaffInvitationResent  PracticeAction = "staff_invitation_resent"
	ActionStaffInvitationChanged PracticeAction = "staff_invitation_changed"
	ActionStaffInvitationRevoked PracticeAction = "staff_invitation_revoked"
	// ActionRequestLinkTurnedOn and ActionRequestLinkTurnedOff are an
	// Owner's switch on the Practice's request link (#3174, ADR-0070):
	// empty diff, the Staff actor and the instant are the record.
	ActionRequestLinkTurnedOn  PracticeAction = "request_link_turned_on"
	ActionRequestLinkTurnedOff PracticeAction = "request_link_turned_off"
	// ActionBAAAccepted is an Owner accepting the Practice's business
	// associate agreement and consenting, in the same act, to the
	// clearinghouse signing enrollment forms for it (#3465) -- diff
	// baaVersion, consentVersion, ipAddress. ActionSigningConsentWithdrawn
	// is the Owner taking that consent back -- diff consentVersion.
	ActionBAAAccepted             PracticeAction = "baa_accepted"
	ActionSigningConsentWithdrawn PracticeAction = "signing_consent_withdrawn"
	ActionConsentWithdrawalSent   PracticeAction = "signing_consent_withdrawal_sent"
	ActionConsentReturnSent       PracticeAction = "signing_consent_return_sent"
	// ActionPayerEnrollmentRequested is an Owner or Admin sending a Payer
	// enrollment (#3469) -- diff payerId, transactionTypes. An enrollment
	// sent again after a rejection records the same action.
	// ActionPayerEnrollmentStatusChanged is the clearinghouse moving one,
	// recorded with DoulaCloud as actor -- diff payerId, transactionTypes,
	// from, to.
	ActionPayerEnrollmentRequested     PracticeAction = "payer_enrollment_requested"
	ActionPayerEnrollmentStatusChanged PracticeAction = "payer_enrollment_status_changed"
	// ActionEnrollmentTaskAssigned is a clearinghouse task landing on a
	// person (#3470), by the clearinghouse's event or an Owner or Admin
	// moving it -- diff taskId, assignedTo. ActionEnrollmentTaskUploaded is
	// the signed PDF sent on to the clearinghouse -- diff taskId, fileName.
	// ActionEnrollmentTaskClosed is the task done at the clearinghouse --
	// diff taskId.
	ActionEnrollmentTaskAssigned PracticeAction = "enrollment_task_assigned"
	ActionEnrollmentTaskUploaded PracticeAction = "enrollment_task_uploaded"
	ActionEnrollmentTaskClosed   PracticeAction = "enrollment_task_closed"
)

// SubjectMembership is the subject_kind every write site that touches
// one person's standing at one Practice records against (subject_id =
// staff_id): staffauth's RecordMembershipEvent (joined, roles_changed,
// employment_type_changed, removed) and its EndSessionsHandler
// (sessions_ended, #473), which names the same relationship even though
// it changes nothing about what the Membership is.
//
// Exported for the same reason SubjectClient is, and with a second
// reason of its own since #872: there is now a read side
// (staffauth.ListMembershipHistoryHandler) whose WHERE clause has to
// match these writers exactly, and one constant is what keeps a writer
// from drifting out of a reader's sight.
const SubjectMembership = "membership"

// SubjectConsultationRequest is the subject_kind of a Consultation
// Request (ADR-0070): subject_id is the request's id. A Staff member's act
// on one (add as a Client, dismiss) records a Staff actor; the 90-day
// expiry and its arrival record system.
const SubjectConsultationRequest = "consultation_request"

// ConsultationRequestAction is one of the fixed action strings a write
// site records against SubjectConsultationRequest.
type ConsultationRequestAction string

// ActionConsultationRequestExpired is the 90-day sweep removing a request
// nobody answered (#3176): the system actor, an empty diff.
const ActionConsultationRequestExpired ConsultationRequestAction = "consultation_request_expired"

// ActionConsultationRequestAdded is a Staff member adding a request as a
// Client, new or already on file (#3177): diff clientId. It names no
// detail the request held. ActionConsultationRequestDismissed is a Staff
// member dismissing one with a reason (#3177): diff reason, and the
// details are deleted in the same act.
const (
	ActionConsultationRequestAdded     ConsultationRequestAction = "consultation_request_added"
	ActionConsultationRequestDismissed ConsultationRequestAction = "consultation_request_dismissed"
)

// ActionConsultationRequestReplied is a Staff member recording that someone
// replied to a waiting request (#3608), and ActionConsultationRequestReplyUndone
// is one taking that back. Both carry an empty diff: the request itself holds
// who and when, and neither names a detail the sender gave.
const (
	ActionConsultationRequestReplied     ConsultationRequestAction = "consultation_request_replied"
	ActionConsultationRequestReplyUndone ConsultationRequestAction = "consultation_request_reply_undone"
)

// ActionConsultationRequestReceived is a request arriving through the
// Practice's request link (#3623), written by consultation_request_receive()
// with the system actor: the sender is not a Staff member or a Client. The
// diff is empty. A reader names the sender by joining the request itself,
// so a dismissal, which deletes the details, leaves the entry nameless.
const ActionConsultationRequestReceived ConsultationRequestAction = "consultation_request_received"

// SubjectPlanTemplate and SubjectClientFieldTemplate are the subject_kinds
// of a Practice's two field templates, recorded by templatefield.RecordChange
// for both.
const (
	SubjectPlanTemplate        = "plan_template"
	SubjectClientFieldTemplate = "client_field_template"
)

// MembershipAction is one of the fixed action strings a write site
// records against SubjectMembership. It exists for the same reason
// EngagementAction does, and #1148 is the reason it exists now: the five
// write sites each passed a bare literal, so "every Membership event"
// was a sentence no test could evaluate and every reader that wanted the
// set hand-copied it. One vocabulary, named once, is what lets a reader
// assert against the write side instead of against a copy of it.
type MembershipAction string

// The whole Membership vocabulary -- every state change one person's
// standing at one Practice can undergo, plus the one act performed
// against it.
const (
	// ActionMembershipJoined records a person coming to hold a
	// Membership: the founding Owner at signup, and anyone accepting an
	// Invitation afterward. Diff carries the roles and employment type
	// she arrives with, and no previous of either.
	ActionMembershipJoined MembershipAction = "joined"

	// ActionRolesChanged and ActionEmploymentTypeChanged are the two
	// facts about a Membership that can move, and they are separate
	// actions rather than one "membership_edited" because an edit that
	// moves both records both -- the history then reads as what changed
	// rather than as a list of times somebody opened the form.
	ActionRolesChanged          MembershipAction = "roles_changed"
	ActionEmploymentTypeChanged MembershipAction = "employment_type_changed"

	// ActionMembershipRemoved records a Membership ending: an Owner or
	// Admin removing somebody, and a person deleting her own login, which
	// ends every Membership she holds. Diff carries the roles and
	// employment type the Membership held, since the row that held them
	// is deleted in the same transaction.
	ActionMembershipRemoved MembershipAction = "removed"

	// ActionSessionsEnded records Staff ending a person's sessions
	// everywhere (#473). It names the same relationship the other four do
	// and changes nothing about what the Membership is, which is why its
	// diff is bare "{}" -- there is nothing to say but who did it and
	// when. On the practice-wide feed with the rest (#1148): holding it
	// back would leave the one Membership event with no reader at all,
	// and an Owner performed it against a named person on a date.
	ActionSessionsEnded MembershipAction = "sessions_ended"

	// ActionSecondFactorCleared records a Platform operator resetting a
	// person's two-factor authentication from ops (#2483), written at
	// each Practice she belongs to. Diff "{}", as sessions_ended's.
	ActionSecondFactorCleared MembershipAction = "second_factor_cleared"

	// ActionCredentialsChanged records a person changing their own NPI or
	// certification on their Account (#3389), written at each Practice
	// they belong to. Diff names the fields that moved, never their
	// values.
	ActionCredentialsChanged MembershipAction = "credentials_changed"

	// ActionProgramEnrollmentRecorded records a doula's Program enrollment
	// being recorded or changed (#3468), by her or by an Owner or Admin.
	// Diff names the program (payerId), the status it now has and the
	// fields that moved, never her ID or the group's NPI.
	// ActionCertificationStatementRecorded records the date she signed New
	// York's Certification Statement (#3468) -- diff signedOn, empty when
	// the date was cleared.
	ActionProgramEnrollmentRecorded      MembershipAction = "program_enrollment_recorded"
	ActionCertificationStatementRecorded MembershipAction = "certification_statement_recorded"

	// ActionPictureAdded, ActionPictureChanged and ActionPictureRemoved
	// record a person adding, replacing or removing their own picture on
	// their Account (#3671), written at each Practice they belong to. Diff
	// "{}": the picture itself is never in the record.
	ActionPictureAdded   MembershipAction = "picture_added"
	ActionPictureChanged MembershipAction = "picture_changed"
	ActionPictureRemoved MembershipAction = "picture_removed"
)

// MembershipActions returns every action a write site records against
// SubjectMembership, sorted -- the same shape MoneyActions and
// StaffingActions already give a caller, so a reader asserting "every
// Membership event reaches the feed" enumerates the write side's own
// vocabulary rather than a hand-copied list of it (#1148).
func MembershipActions() []MembershipAction {
	out := []MembershipAction{
		ActionMembershipJoined,
		ActionRolesChanged,
		ActionEmploymentTypeChanged,
		ActionMembershipRemoved,
		ActionSessionsEnded,
		ActionSecondFactorCleared,
		ActionCredentialsChanged,
		ActionProgramEnrollmentRecorded,
		ActionCertificationStatementRecorded,
		ActionPictureAdded,
		ActionPictureChanged,
		ActionPictureRemoved,
	}
	slices.Sort(out)
	return out
}

// SystemActorName is what ActorSystem renders as -- ADR-0022:
// "DoulaCloud", never "System". Every reader that resolves an activity row's
// actor to a display name falls back to this constant for actor_kind =
// 'system', rather than each caller inventing its own string.
const SystemActorName = "DoulaCloud"

// OperatorActorName is what ActorOperator renders as: the person's name
// with DoulaCloud, "Mark Goho at DoulaCloud", never DoulaCloud alone
// (ADR-0022's amendment of 2026-10-31).
func OperatorActorName(operatorName string) string {
	return operatorName + " at " + SystemActorName
}

// UnnamedOperatorActorName is an operator whose name a reader cannot be
// given: still someone at DoulaCloud, never DoulaCloud alone (ADR-0022:86).
const UnnamedOperatorActorName = "Someone at " + SystemActorName

// DepartedStaffName is what a Staff member reads as once no reader can
// reach her staff row any more -- staff_practice_visibility (00002)
// admits a staff row only while that person holds a Membership at the
// current Practice, so a name a row still refers to (an actor's, or a
// Visit reassignment's two sides) resolves to NULL the moment her
// Membership ends. A name is what the reader came for and a bare uuid
// tells her nothing, so the entry says plainly that the person is gone
// (#887).
//
// Here rather than in one reader's own package because two readers now
// need it -- the Engagement ledger's reassignment sentence and the
// Membership history's actor (#872) -- and a Practice must not meet two
// different words for the same absence.
const DepartedStaffName = "a former colleague"

// StaffActorDisplayName is DepartedStaffName's Client-facing sibling:
// the word a Client-portal surface uses in the same "this row's Staff
// person cannot be named" situation. It is a different word on purpose
// -- portal/activity.go's own redaction reasoning is GLOSSARY.md's rule
// that a Client never learns which individual inside the Practice acted,
// which is not what DepartedStaffName answers (Staff readers are
// entitled to know a colleague acted, just not who once she is gone).
// The two situations collide on the Client-portal Visits screen and
// Message thread: 00111/00105's SELECT policies admit a departed-but-not-
// redacted Doula's row to a Client who worked with her (#1077), so this
// word is reached there only for the one case that policy still
// excludes on purpose -- a Doula who deleted her own login under
// ADR-0033.
//
// Here, next to DepartedStaffName, for the same reason that one is here:
// three Client-facing readers now need it -- portal/activity.go's
// blanket redaction, portal/visits.go's listPortalVisits, and
// message.ClientListHandler (#1198) -- and a Client must not meet a
// second word for it.
const StaffActorDisplayName = "Your practice"

// EngagementAction is one of the fixed action strings a write site
// records against SubjectEngagement. Named in one place so a write site
// can't typo a string the read side's money filter (see IsMoney) has to
// match exactly -- #476's punch list of every Engagement-scoped state
// change ADR-0022's ledger names.
type EngagementAction string

// The full action vocabulary #476 asks every Engagement-scoped write
// site to record.
const (
	ActionEngagementCreated   EngagementAction = "engagement_created"
	ActionEngagementCompleted EngagementAction = "engagement_completed"

	// ActionCarePhaseChanged records an Engagement's intake -> active
	// move (#253, ADR-0015), manual or automatic -- the only transition
	// on engagements.status besides reaching 'completed', which stays
	// its own ActionEngagementCompleted. Written by
	// engagement.TransitionHandler.
	ActionCarePhaseChanged EngagementAction = "care_phase_changed"

	// ActionEngagementReopened records an Owner or Admin moving a
	// completed Engagement back to active (ADR-0015's one correction
	// move). Its diff carries both sides of the status and of the ending
	// reason and note the move clears. In staffingActions below: see that
	// map's own comment for why the three facts #1423 moved out of
	// engagement_events stay off a Client's ledger.
	ActionEngagementReopened EngagementAction = "engagement_reopened"

	// ActionKindChanged records an Engagement's kind moving (#874,
	// ADR-0015) -- diff kindBefore/kindAfter. Written by
	// engagement.ChangeKindHandler. In staffingActions below.
	ActionKindChanged EngagementAction = "kind_changed"

	// ActionDueDateChanged records an Engagement's due date being set or
	// moved after its Engagement Request was approved (#2013, ADR-0015)
	// -- diff dueDateBefore (null for a first date) and dueDateAfter, two
	// YYYY-MM-DD calendar days. Written by engagement.ChangeDueDateHandler.
	// In staffingActions below, beside ActionKindChanged.
	ActionDueDateChanged EngagementAction = "due_date_changed"

	// ActionBirthOutcomeRecorded records a birth outcome and the date the
	// pregnancy ended being recorded, corrected or cleared (#293) -- diff
	// birthOutcomeBefore/After and pregnancyEndedOnBefore/After. One
	// action for all three, read off the diff: a null before is a first
	// recording, a null after clears a value entered on the wrong
	// Engagement. Written by engagement.RecordBirthOutcomeHandler. In
	// staffingActions below: ADR-0015 rules the outcome "staff-only,
	// never Client-facing".
	ActionBirthOutcomeRecorded EngagementAction = "birth_outcome_recorded"

	// ActionContractCreated, ActionContractSent, ActionContractSigned and
	// ActionContractVoided name the Contract *entity*'s own lifecycle --
	// not in moneyActions below (#972): an employed Doula performs three
	// of these four herself under #282, and a rule that hid a person's
	// own act from her was incoherent. #967 gave a Contract's amount a
	// real column, so none of these four carries a price in its diff any
	// more either -- ActionContractPriced is the one action that does.
	ActionContractCreated EngagementAction = "contract_created"
	ActionContractSent    EngagementAction = "contract_sent"
	ActionContractSigned  EngagementAction = "contract_signed"
	ActionContractVoided  EngagementAction = "contract_voided"

	// ActionContractVoidedByErasure records a Contract that was not signed
	// being voided because its Client was erased (#2990), one entry per
	// Contract, written by redact_client_record with the erasure's own
	// actor and instant. Its own action, not ActionContractVoided, so it
	// never reads as a Staff void. In staffingActions below: she is erased.
	ActionContractVoidedByErasure EngagementAction = "contract_voided_by_erasure"

	// ActionContractEdited records a save that moved a Draft Contract's
	// merge-field values (#2520); a save that moves none records nothing.
	// The diff names the changed fields, never their values. In
	// staffingActions below: she never reads a Draft, so nothing of hers
	// changed until it is sent.
	ActionContractEdited EngagementAction = "contract_edited"

	// ActionContractOpened records the Client's first open of her Sent
	// Contract (#2952), once, as her act. Staff-only on the ledger.
	ActionContractOpened EngagementAction = "contract_opened"

	// ActionContractReminded records a Staff member reminding the Client
	// of her Sent Contract by email (#2951), one entry per reminder. In
	// staffingActions below: the Practice's act of chasing, not a change
	// to anything of hers.
	ActionContractReminded EngagementAction = "contract_reminded"

	// ActionContractPriced records a Contract's amount being set for the
	// first time, at creation -- PostContractHandler's own write,
	// alongside (never instead of) ActionContractCreated (#972). Diff
	// carries amountCentsBefore (always 0: nothing existed to have a
	// price before) and amountCentsAfter, the same shape
	// ActionContractAmountOverridden and ActionContractAmountRepriced
	// already use, so a reader never needs a fourth diff shape for a
	// Contract's price. In the money set: this is the fact
	// ActionContractCreated's own diff used to carry until #972 moved it
	// out, when leaving it in ActionContractCreated's diff would have
	// leaked the Practice's price to a contractor now that entity action
	// is unrestricted.
	ActionContractPriced EngagementAction = "contract_priced"

	// ActionContractAmountOverridden records an Owner or an Admin
	// overriding a Contract's rate-card-derived amount (#967) -- Diff
	// carries amountCentsBefore and amountCentsAfter, mirroring
	// practicerate's own rateDiff shape. Never fired once a Contract is
	// signed or voided: PutContractAmountHandler refuses both (#967's
	// AC, "a signed Contract's amount never changes for any reason").
	ActionContractAmountOverridden EngagementAction = "contract_amount_overridden"

	// ActionContractAmountRepriced records a Contract's amount moving
	// because the Practice's rate card changed underneath it (#968) --
	// Diff carries amountCentsBefore and amountCentsAfter, the same
	// shape ActionContractAmountOverridden's diff already uses. Always a
	// SystemActor (ADR-0022): nobody performed this, practicerate's
	// PutRateHandler did, as a side effect of the rate change a Staff
	// member actually made (which gets its own practice_rate_changed
	// entry against the Practice, not this one). Never fired for a
	// Contract that is signed, voided, or has amount_overridden set --
	// PutRateHandler's reprice pass excludes all three.
	ActionContractAmountRepriced EngagementAction = "contract_amount_repriced"

	// ActionContractVoidRequested and ActionContractVoidDeclined record
	// #971's own two acts: a Doula (employed or, on a granted attachment,
	// a contractor) asking for a Signed Contract to be voided, and an
	// Owner or Admin refusing that ask with a reason of their own --
	// distinct from ActionContractVoided, which is the Owner/Admin acting
	// on the ask by actually voiding. Never fired by the same request:
	// PostVoidRequestHandler only ever writes the first, the decline
	// handler only ever the second.
	ActionContractVoidRequested EngagementAction = "contract_void_requested"
	ActionContractVoidDeclined  EngagementAction = "contract_void_declined"

	ActionVisitLogged     EngagementAction = "visit_logged"
	ActionVisitReassigned EngagementAction = "visit_reassigned"

	// DiffKeyAssignedStaffIDBefore and DiffKeyAssignedStaffIDAfter are
	// the two keys an ActionVisitReassigned diff carries, naming the
	// Staff member the Visit came off and the one it went to -- the
	// same before/after convention ActionVisitScheduled's
	// scheduledAtBefore/scheduledAtAfter already uses, not a third one.
	// Both hold ids; a reader resolves them to names on the read, the
	// way actorName is resolved (#887). They live here rather than in
	// visit/ because the write side and the Engagement ledger's read
	// both name them, and one constant is what keeps the two from
	// drifting apart.
	DiffKeyAssignedStaffIDBefore = "assignedStaffIdBefore"
	DiffKeyAssignedStaffIDAfter  = "assignedStaffIdAfter"

	// DiffKeyVisitScheduledAt and DiffKeyVisitCreatedAt say which Visit an
	// ActionVisitReassigned entry moved (#2666): the Visit's scheduled
	// instant when it moved (a JSON null for a Visit with no date) and the
	// instant it was added, which never changes and so tells two undated
	// Visits apart. Rows written before #2666 carry neither.
	DiffKeyVisitScheduledAt = "visitScheduledAt"
	DiffKeyVisitCreatedAt   = "visitCreatedAt"

	// DiffKeyVisitScheduledEndAt is the planned end beside
	// DiffKeyVisitScheduledAt (#3935). DiffKeyOverlapAllowed is there, and
	// true, where Staff saved the Visit over the warning that its Doula has
	// another then.
	DiffKeyVisitScheduledEndAt = "visitScheduledEndAt"
	DiffKeyOverlapAllowed      = "overlapAllowed"

	// DiffKeyVisitsAddedTogether is how many Visits one act added, this one
	// counted, on an ActionVisitLogged entry for one of several (#3936).
	DiffKeyVisitsAddedTogether = "visitsAddedTogether"

	// DiffKeyCausedBy is the action whose write made an automatic
	// ActionCarePhaseChanged move, beside the Visit it wrote (#3756). A
	// manual move, and a row written before #3756, carries none.
	DiffKeyCausedBy = "causedBy"

	// DiffKeyContractID, DiffKeyOfferID, DiffKeyInvoiceID, DiffKeyVisitID,
	// DiffKeySuperbillID and DiffKeyClaimID name the record an Engagement
	// entry is about
	// (#3623), so a Staff reader can say what the entry opens. Written
	// through About.
	DiffKeyContractID  = "contractId"
	DiffKeyOfferID     = "offerId"
	DiffKeyInvoiceID   = "invoiceId"
	DiffKeyVisitID     = "visitId"
	DiffKeySuperbillID = "superbillId"
	DiffKeyClaimID     = "claimId"

	// ActionVisitRequested, ActionVisitRequestChanged and
	// ActionVisitRequestCanceled are a Client asking for a Visit, changing
	// what she asked for, and withdrawing it (#3685, ADR-0079): always a
	// ClientActor. ActionVisitRequestAnswered is a Staff member adding the
	// Visit that answers it, and ActionVisitRequestClosed a Staff member
	// closing it without one, by a reply or by completing care. None
	// carries the Client's days, times or note; DiffKeyVisitRequestID names
	// the request, and an answer also names the Visit (DiffKeyVisitID).
	ActionVisitRequested       EngagementAction = "visit_requested"
	ActionVisitRequestChanged  EngagementAction = "visit_request_changed"
	ActionVisitRequestCanceled EngagementAction = "visit_request_canceled"
	ActionVisitRequestAnswered EngagementAction = "visit_request_answered"
	ActionVisitRequestClosed   EngagementAction = "visit_request_closed"
	DiffKeyVisitRequestID                       = "visitRequestId"

	// ActionVisitListItemAdded, ActionVisitListItemChanged,
	// ActionVisitListItemRemoved and ActionVisitListItemDone are the list kept
	// for the next Visit (#3934). Either side adds, and changes and removes
	// what they added; Staff mark done. DiffKeyVisitListItemID names the item; its words are never
	// carried.
	ActionVisitListItemAdded   EngagementAction = "visit_list_item_added"
	ActionVisitListItemChanged EngagementAction = "visit_list_item_changed"
	ActionVisitListItemRemoved EngagementAction = "visit_list_item_removed"
	ActionVisitListItemDone    EngagementAction = "visit_list_item_done"
	DiffKeyVisitListItemID                      = "visitListItemId"

	// ActionVisitScheduled records a Visit's scheduled date/time being
	// set, changed or cleared (#250) -- its own action, distinct from
	// ActionVisitLogged (the row being typed) and ActionVisitReassigned
	// (which Doula covers it). Deliberately absent from staffingActions
	// below: unlike a reassignment, which names which Doula covers a
	// Visit (a Practice roster fact), when a Visit happens is a fact
	// about a Client's own care, the same footing ActionVisitLogged
	// already stands on -- neither is excluded from her own portal
	// ledger.
	ActionVisitScheduled EngagementAction = "visit_scheduled"

	// ActionCarePlanEdited and ActionBirthPlanEdited record a Staff save of
	// an Engagement's Care Plan or Birth Plan (plans.PutInstanceHandler).
	// Two actions, not one with the plan in its diff (#2066): a Care Plan
	// is "never shown in the Client portal" (GLOSSARY.md), so its save has
	// to be left out of her ledger by the portal reader's own SQL, which
	// excludes by action and reads no diff -- see staffingActions below.
	// The Birth Plan's save stays on her ledger: it is her document.
	ActionCarePlanEdited  EngagementAction = "care_plan_edited"
	ActionBirthPlanEdited EngagementAction = "birth_plan_edited"

	// ActionCarePlanStarted and ActionBirthPlanStarted record a Staff
	// member starting an Engagement's Care Plan or Birth Plan
	// (plans.PostInstanceHandler, #2133), so a Plan started and never
	// saved still answers "who started this, and when?". One action per
	// plan for #2066's reason: the Care Plan's start stays off her
	// ledger by action (staffingActions below); her Birth Plan's start
	// stays on it.
	ActionCarePlanStarted  EngagementAction = "care_plan_started"
	ActionBirthPlanStarted EngagementAction = "birth_plan_started"

	// ActionVisitNotesEdited records a Visit's free-text notes being
	// written or re-written (#251) -- staff-only content (ADR-0006), but
	// the action itself is not: deliberately absent from staffingActions
	// below, the same footing ActionBirthPlanEdited already stands on.
	// A Client may see that her Visit's notes were updated; she does not
	// see what they say, since Diff never carries the text (see notes.go).
	ActionVisitNotesEdited EngagementAction = "visit_notes_edited"

	// ActionVisitTimingRecorded records a Visit's start time or duration
	// being set, changed or cleared (#3472). Not a staffing action: when
	// and how long a Visit ran is a fact about the Client's own care, the
	// footing ActionVisitScheduled stands on. Its Diff carries a before and
	// an after for each field.
	ActionVisitTimingRecorded EngagementAction = "visit_timing_recorded"

	// ActionVisitTypeSet records a Staff member saying what a Visit was:
	// prenatal, birth or postpartum (#3870). In staffingActions below: a
	// Visit's type is never shown to a Client (GLOSSARY.md, Visit).
	ActionVisitTypeSet EngagementAction = "visit_type_set"
	// ActionVisitPlaceSet records a Staff member saying where a Visit happened,
	// or clearing it (#3865), with the place it had and the one it has.
	ActionVisitPlaceSet EngagementAction = "visit_place_set"

	// ActionHandoffNoteAdded records a Staff member leaving a handoff note
	// (#3931). Its Diff is empty: the note's words stay on the note.
	ActionHandoffNoteAdded EngagementAction = "handoff_note_added"

	// ActionBirthPlanAcknowledged records a Client confirming she has
	// read her Birth Plan (#301, v1: acknowledgment only -- she cannot
	// edit a field or suggest a change). Always a ClientActor: it is her
	// own act, never Staff's on her behalf. A Staff edit that changes the
	// Plan Instance's stored answers clears the acknowledgment itself
	// (plans.PutInstanceHandler) but records no activity row of its own --
	// that edit already fires ActionBirthPlanEdited.
	ActionBirthPlanAcknowledged EngagementAction = "birth_plan_acknowledged"

	ActionOfferSent       EngagementAction = "offer_sent"
	ActionOfferAccepted   EngagementAction = "offer_accepted"
	ActionOfferDeclined   EngagementAction = "offer_declined"
	ActionOfferSuperseded EngagementAction = "offer_superseded"
	ActionOfferWithdrawn  EngagementAction = "offer_withdrawn"

	ActionInvoiceRaised EngagementAction = "invoice_raised"
	ActionInvoicePaid   EngagementAction = "invoice_paid"

	// ActionInvoiceNoticeSent records DoulaCloud emailing the Client that she
	// has a new invoice, or that her card payment arrived (#3427). One entry
	// for each Invoice a sent mail told her about, as the system; the diff names which. In staffingActions
	// below, and in no money set: the mail names no amount.
	ActionInvoiceNoticeSent EngagementAction = "invoice_notice_sent"

	// ActionPaymentRecorded records a manually recorded Payment (#271) --
	// a check, a bank transfer, or cash, never money Stripe itself moved
	// (that stays ActionInvoicePaid, unchanged). Always a StaffActor: an
	// Owner or Admin typed it in, unlike a Stripe payment, which is the
	// Client's own act.
	ActionPaymentRecorded EngagementAction = "payment_recorded"
	// ActionInvoiceVoided and ActionInvoiceWrittenOff record the two
	// Staff-initiated ways a by-hand Invoice leaves 'open' without being
	// paid (#271) -- a mistyped amount, or one the Practice has given up
	// collecting. Neither reverses a Payment; both act on an Invoice that
	// was never paid.
	ActionInvoiceVoided     EngagementAction = "invoice_voided"
	ActionInvoiceWrittenOff EngagementAction = "invoice_written_off"
	// ActionSuperbillDraftStarted records a Staff member starting a
	// Superbill draft on an Engagement (#3392). Its diff holds the lines
	// drafted and no identity column. In moneyActions, and in
	// staffingActions below: a draft has not been issued, so nothing of it
	// reaches the Client.
	ActionSuperbillDraftStarted EngagementAction = "superbill_draft_started"
	// ActionSuperbillDraftDeleted records a Staff member deleting a draft;
	// it sits in the same two sets as ActionSuperbillDraftStarted.
	ActionSuperbillDraftDeleted EngagementAction = "superbill_draft_deleted"
	// ActionSuperbillIssued records an Owner or an Admin issuing a
	// Superbill (#3393), and ActionSuperbillDownloaded someone downloading
	// an issued one. The diff of each holds the reference, the total and
	// the line count, and no identity column. Both are in moneyActions, so
	// a Doula with Engagement reach does not read a total, and neither is in
	// staffingActions, so the Client's ledger shows each in her own words.
	ActionSuperbillIssued     EngagementAction = "superbill_issued"
	ActionSuperbillDownloaded EngagementAction = "superbill_downloaded"
	// ActionSuperbillVoided records an Owner or an Admin voiding an issued
	// Superbill (#3397). Its diff holds the reference, the total and the line
	// count; the reason is free text a Staff member may have written about the
	// Client, so it lives only on the Superbill, where Erasure blanks it. In
	// moneyActions, and in staffingActions: a correction is the Practice's
	// own business, and her portal list already dropped the Superbill.
	ActionSuperbillVoided EngagementAction = "superbill_voided"

	// ActionPayerRecorded, ActionPayerChanged and ActionPayerEnded record who
	// pays for an Engagement's care (#3466, #3381): a Payer recorded, replaced
	// from a date, or given its last day. The first sealed Engagement actions:
	// the diff carries a member ID, so it is sealed under the Client's key and
	// activityopen opens it for Staff, never the member ID. Each is in staffingActions: the
	// Client reads one line about who pays, never the record of how it came to
	// be.
	ActionPayerRecorded EngagementAction = "payer_recorded"
	ActionPayerChanged  EngagementAction = "payer_changed"
	ActionPayerEnded    EngagementAction = "payer_ended"
	// ActionEligibilityChecked records an Eligibility check a Staff member
	// asked for on a Payer (#3467): the outcome, the plan the payer named and
	// the dates it reports, sealed under the Client's key like the Payer
	// actions. The plan a check sets is recorded beside it as a payer_changed
	// entry with DoulaCloud as the actor. In staffingActions.
	ActionEligibilityChecked EngagementAction = "eligibility_checked"
	// ActionInvoiceMedicaidOverride records an Owner stating that an Invoice
	// on an Engagement with a Medicaid Payer is for a service the program
	// does not cover (#3478): the service, chosen from the program's list or
	// written in. The Invoice raised under it carries this entry's id. In
	// moneyActions, and in staffingActions: the Client reads the Invoice, not
	// the Practice's reasoning for raising it.
	ActionInvoiceMedicaidOverride EngagementAction = "invoice_medicaid_override"
	// ActionClaimDrafted, ActionClaimDraftDeleted and
	// ActionBirthAttestationRecorded record a Claim draft started from Visits,
	// thrown away, and the rendering Doula attesting that a licensed
	// practitioner attended the birth (#3473). Each diff holds ids and counts
	// and no member ID or amount, so it stays plaintext. All three are in
	// staffingActions: the Client never reads about a claim.
	ActionClaimDrafted             EngagementAction = "claim_drafted"
	ActionClaimDraftDeleted        EngagementAction = "claim_draft_deleted"
	ActionBirthAttestationRecorded EngagementAction = "birth_attestation_recorded"
	// ActionClaimSubmitted records a Staff member sending a Claim (#3474): the
	// version frozen and queued for the clearinghouse. ActionEligibilityOverride
	// records her stating that coverage was confirmed another way after a check
	// outage, for the dates she names. ActionClaimNotSent and
	// ActionClaimSendFailed are DoulaCloud's own: the clearinghouse's edits
	// refused the Claim, or the send never got through. Each diff holds ids,
	// dates and the clearinghouse's words about the Claim, so it is sealed
	// under the Client's key, and each is in staffingActions.
	//
	// ActionRemittanceOverride records her sending a Claim while the Practice
	// has no live remittance enrollment with the Payer (#3868), so its payment
	// is followed outside DoulaCloud.
	ActionClaimSubmitted      EngagementAction = "claim_submitted"
	ActionEligibilityOverride EngagementAction = "eligibility_override"
	//
	// ActionDelayReasonGiven records the reason she gave for a Claim past the
	// Payer's filing window (#3864), and the day that delay ended.
	ActionRemittanceOverride EngagementAction = "remittance_override"
	ActionDelayReasonGiven   EngagementAction = "delay_reason_given"
	ActionClaimNotSent       EngagementAction = "claim_not_sent"
	ActionClaimSendFailed    EngagementAction = "claim_send_failed"
	// ActionClaimFileReceived records a file the payer returned for a Claim
	// (#3475), matched by its patient control number: DoulaCloud is the actor.
	// ActionClaimStatusChecked records a Staff member asking the payer where
	// the Claim stands. ActionClaimRefiled records a Claim the payer never
	// adjudicated being made ready to file again after a fix, with the same
	// patient control number. Each diff holds ids, amounts and the payer's
	// words, so it is sealed under the Client's key, and each is in
	// staffingActions.
	ActionClaimFileReceived  EngagementAction = "claim_file_received"
	ActionClaimStatusChecked EngagementAction = "claim_status_checked"
	ActionClaimRefiled       EngagementAction = "claim_refiled"
	// ActionClaimCorrected records a person opening a sent Claim as a
	// correction, with the version it follows and the frequency code it goes
	// with: 7 replaces a paid version, 1 sends a denied one again (#3863).
	// ActionClaimLineChanged records her changing a field on a line of that
	// draft, with what it was and what it became. ActionClaimCorrectionDiscarded
	// records her dropping the draft unsent. ActionClaimVoided records her
	// withdrawing a sent Claim (frequency code 8), with the reason she gave.
	// Each diff holds ids and her words, so it is sealed under the Client's
	// key, and each is in staffingActions (#3476).
	ActionClaimCorrected           EngagementAction = "claim_corrected"
	ActionClaimLineChanged         EngagementAction = "claim_line_changed"
	ActionClaimCorrectionDiscarded EngagementAction = "claim_correction_discarded"
	ActionClaimVoided              EngagementAction = "claim_voided"
	// ActionClaimPayerChanged records a person moving Visits to a new Claim to
	// the Payer that covers them now (#4080), with both Claims and the Payer.
	ActionClaimPayerChanged EngagementAction = "claim_payer_changed"
	// ActionPaymentReversed records reversing a manually recorded Payment
	// (#945) -- a new, additive payments row, never an edit of the
	// original, that returns the Invoice to 'open' once nothing covers it
	// any more. Always a StaffActor, the same reasoning
	// ActionPaymentRecorded carries: an Owner or Admin chose to undo it,
	// never the Client's own act.
	ActionPaymentReversed EngagementAction = "payment_reversed"
	// ActionPaymentRefunded records money a Client had genuinely paid
	// going back to her (#1009) -- an additive payments row pointing at
	// the Payment it returns, which leaves the Invoice at 'paid'. The
	// opposite fact from ActionPaymentReversed, which says the money never
	// arrived and puts the Client back in debt; kept as its own action so
	// "who returned this money, when, and how much" never reads as an
	// undo. A StaffActor when an Owner or Admin issued or recorded it here;
	// a SystemActor when the Connect webhook recorded one a Practice issued
	// from her own Stripe Dashboard, since no Staff member of this system
	// did it.
	ActionPaymentRefunded EngagementAction = "payment_refunded"

	// ActionContractorFeePaid records an Owner or Admin recording that the
	// Practice paid a contractor Doula her accepted fee outside DoulaCloud
	// (#2271, a Fee Payment in GLOSSARY.md), and
	// ActionContractorFeePaymentReversed the additive row that undoes a
	// mistaken one (#945's shape). Always a StaffActor. The diff carries
	// only DiffKeyAttachedStaffID, never the amount: an employee Doula
	// reads this ledger, and a contractor's fee is between her and the
	// Practice (ADR-0008).
	ActionContractorFeePaid            EngagementAction = "contractor_fee_paid"
	ActionContractorFeePaymentReversed EngagementAction = "contractor_fee_payment_reversed"

	// OriginStripeDashboard is a diff's "origin" when the Connect webhook
	// recorded something the Practice did in her own Stripe account rather
	// than here: a payment_refunded Refund she issued from her Stripe
	// Dashboard (#1009), or an invoice_written_off Stripe marked
	// uncollectible (#2224). Named here, on the write side, so payments
	// (which writes it) and engagement (whose Staff-facing sentence reads
	// it) spell it once.
	OriginStripeDashboard = "stripe_dashboard"

	// ActionInvoicePaymentFailed records one failed attempt to pay a
	// Stripe-backed Invoice (#2224): a declined card, a bank debit that
	// bounced, a redirect method she abandoned. The Invoice stays 'open',
	// as Stripe keeps it, so she can try again. Always a ClientActor -- the
	// attempt was hers, the same reasoning ActionInvoicePaid carries. Its
	// diff carries DiffKeyPaymentMethodType when Stripe could say which
	// method was tried.
	ActionInvoicePaymentFailed EngagementAction = "invoice_payment_failed"

	// ActionInvoicePaymentProcessing records a payment that is on its way
	// (#2225): Stripe reported a PaymentIntent on a Stripe-backed Invoice
	// as processing, as a bank debit is for days before it clears. The
	// Invoice stays 'open', as Stripe keeps it. Its end is recorded by
	// ActionInvoicePaid or ActionInvoicePaymentFailed. Always a
	// ClientActor -- the payment was hers -- and its diff carries
	// DiffKeyPaymentMethodType when Stripe names the method.
	ActionInvoicePaymentProcessing EngagementAction = "invoice_payment_processing"

	// DiffKeyPaymentMethodType is the one diff key of
	// ActionInvoicePaymentFailed and ActionInvoicePaymentProcessing:
	// Stripe's own payment method type ("card", "us_bank_account").
	// Here because payments writes it and engagement's Staff-facing
	// sentence reads it.
	DiffKeyPaymentMethodType = "paymentMethodType"

	ActionPortalInviteSent EngagementAction = "portal_invite_sent"

	// ActionPortalAccountProvisioned records the Portal Account
	// portalinvite.acceptInvite creates (#616) -- always a ClientActor,
	// since accepting her own invitation is the one path that reaches it.
	ActionPortalAccountProvisioned EngagementAction = "portal_account_provisioned"

	// ActionPortalAccountLinked records the other shape acceptInvite's
	// accept can take (#309, ADR-0015): the caller already holds a
	// Portal Account for this sign-in address, and accepting attaches
	// this Engagement's Client to it rather than minting a new one.
	// Distinct from ActionPortalAccountProvisioned because no Portal
	// Account came into being here -- an existing one gained reach into
	// a new Practice.
	ActionPortalAccountLinked EngagementAction = "portal_account_linked"

	// ActionPortalInviteRefused records the accept ADR-0015 refuses
	// (#2279): the caller's Portal Account already reaches another Client
	// at this Practice, so this record's invite can never be accepted.
	// Always a ClientActor. In staffingActions below: nothing of hers
	// changed, and the way on is the Practice's merge of the two records.
	ActionPortalInviteRefused EngagementAction = "portal_invite_refused"

	// #303: a Client's own push-notification preference change, recorded
	// against her Engagement (notificationpref's PUT handler). Neither
	// action belongs in moneyActions or staffingActions below -- it is
	// neither the Practice's price nor its roster -- so it surfaces on both
	// the Client's own portal ledger and the Staff-side Engagement feed
	// unfiltered.
	ActionPushNotificationsEnabled  EngagementAction = "push_notifications_enabled"
	ActionPushNotificationsDisabled EngagementAction = "push_notifications_disabled"

	// #1093's on-call acts. A coverage gap is a stated time one attached
	// Doula cannot be reached, and each of its three writes is its own
	// action, so "when was cover arranged, and by whom" reads straight off
	// the ledger. A narrowing is the part of the window one Doula is on
	// call for; the rule is how this Engagement's window starts, where it
	// departs from the Practice's. All five are in staffingActions below:
	// who is on call, and who cannot be reached, are the Practice's roster,
	// not something of hers that changed.
	ActionCoverageGapCreated     EngagementAction = "coverage_gap_created"
	ActionCoverageGapUpdated     EngagementAction = "coverage_gap_updated"
	ActionCoverageGapCleared     EngagementAction = "coverage_gap_cleared"
	ActionOnCallNarrowingChanged EngagementAction = "on_call_narrowing_changed"
	ActionOnCallRuleChanged      EngagementAction = "on_call_rule_changed"

	// ActionDoulaAttached records a person deciding a Doula is on this
	// Engagement, with no Offer and no Visit in between (#1596, ADR-0008's
	// amendment on #1515): today, approval of an Engagement Request that
	// names her. The actor is who decided it, the row's created_at is
	// when, and the diff names the Doula, so "who attached her, and when"
	// reads off the ledger. An Offer's acceptance and a Visit that names
	// her write a granted Attachment too, and each already has its own
	// action. In staffingActions below: who is on a birth is the roster.
	ActionDoulaAttached EngagementAction = "doula_attached"

	// ActionDoulaTakenOff records an Owner or an Admin taking a Doula off
	// an Engagement (#2596): the actor is who decided it, the row's
	// created_at is when, and the diff names the Doula under the same key
	// ActionDoulaAttached uses. In staffingActions below, for the same
	// reason.
	ActionDoulaTakenOff EngagementAction = "doula_taken_off"

	// DiffKeyAttachedStaffID is the one key an ActionDoulaAttached diff
	// carries: the id of the Staff member who was attached. An
	// ActionContractorFeePaid or ActionContractorFeePaymentReversed diff
	// carries it too, naming the Doula whose fee it was (#2271), and so does
	// an ActionOnCallNarrowingChanged diff, naming the Doula whose days
	// changed (#2991), and an ActionOfferSent diff, naming the Doula the Offer
	// went to when she is already Staff (#3105). A reader
	// resolves it to her name on the read, the way
	// DiffKeyAssignedStaffIDAfter is resolved (#887). Here, and not in
	// engagementrequest, because the write and the Engagement ledger's
	// read both name it.
	DiffKeyAttachedStaffID = "attachedStaffId"
)

// moneyActions is what ADR-0008's read table keeps off a contractor's
// ledger: the Practice's price (Contract) and its Invoice/payment
// history. It no longer keeps these off an employed Doula's, per #282 --
// bypassesRestriction (api/internal/activitygate/gate.go) is what still
// admits her. A contractor's own agreed fee is a different fact -- it
// lives on the Offer she accepted, which is not in this set and stays on
// her ledger.
//
// #972 removed ActionContractCreated, ActionContractSent,
// ActionContractSigned and ActionContractVoided from this set: none of
// the four carries a price any more (ActionContractPriced does), so
// hiding the Contract *entity*'s own lifecycle from a contractor served
// no purpose ADR-0008's money tier actually asks for -- only the price
// itself does. ActionContractVoidRequested and ActionContractVoidDeclined
// (#971) stay out for the same reason: neither carries a dollar figure.
var moneyActions = map[EngagementAction]bool{
	ActionContractPriced:           true,
	ActionContractAmountOverridden: true,
	ActionContractAmountRepriced:   true,
	ActionInvoiceRaised:            true,
	ActionInvoiceMedicaidOverride:  true,
	ActionInvoicePaid:              true,
	ActionInvoicePaymentFailed:     true,
	ActionInvoicePaymentProcessing: true,
	ActionPaymentRecorded:          true,
	ActionInvoiceVoided:            true,
	ActionInvoiceWrittenOff:        true,
	ActionSuperbillDraftStarted:    true,
	ActionSuperbillDraftDeleted:    true,
	ActionSuperbillIssued:          true,
	ActionSuperbillDownloaded:      true,
	ActionSuperbillVoided:          true,
	ActionPaymentReversed:          true,
	ActionPaymentRefunded:          true,
	// #2271: what the Practice paid one contractor is not another's to read.
	ActionContractorFeePaid:            true,
	ActionContractorFeePaymentReversed: true,
}

// MoneyActions returns every action ADR-0008 keeps Owner/Admin-only,
// sorted for a deterministic query string. activitygate's engagement Rule
// (api/internal/activitygate) adapts this into its RestrictedActions
// -- never a hand-copied literal list, so the write side (which
// names these actions) and the read side (which filters them) can never
// drift apart.
func MoneyActions() []EngagementAction {
	out := make([]EngagementAction, 0, len(moneyActions))
	for a := range moneyActions {
		out = append(out, a)
	}
	slices.Sort(out)
	return out
}

// staffingActions is what GLOSSARY.md's Activity entry keeps off a
// Client's own portal ledger (#486): "she reads her own Activity ...
// never who inside the Practice did what." The set is that whole
// sentence, not the roster alone. An Offer is Doula staffing -- who was
// asked, who accepted, who was bumped -- and a Visit reassignment is
// which Doula covers it, not that a Visit happened; both are facts about
// the Practice's own roster. A void request and its refusal (#971) are
// the same sentence in its other framing: the Practice deliberating with
// itself about her Contract, with nothing of hers changed either way
// (#1096). The test that decides membership is whether something of hers
// changed -- ActionContractVoided does, and stays on her ledger, so a
// granted ask still reaches her as the void itself.
//
// Money actions (moneyActions above) are a different, Staff-role-only cut
// and are deliberately absent here: GLOSSARY.md also says "her money", so
// a Client keeps every Contract and Invoice entry on her own Engagement.
//
// Three members do not pass that test, and are here by a separate rule
// (#1423). ActionEngagementReopened, ActionKindChanged and
// ActionBirthOutcomeRecorded are the Practice's own record of how an
// Engagement's mutable facts came to be, which ADR-0015 made "never
// readable from a portal session -- the audit trail is the Practice's
// record of its own acts". They lived in engagement_events (00090) for
// that reason until #1423 folded that table into this one; listing them
// here keeps them exactly as far from a Client as the dropped table did.
// The birth outcome is also staff-only in its own right (ADR-0015, "The
// birth outcome, and where it does not reach"). Completion and the intake
// -> active move are not here: a Client already reads that her care began
// and ended, and the portal's read carries no diff, so the ending reason
// those rows now hold never reaches her.
//
// ActionCarePlanEdited is here by a third rule (#2066): the Care Plan is
// staff-only and "never shown in the Client portal" (GLOSSARY.md,
// ADR-0006), so even the fact that it changed stays off her ledger.
// ActionCarePlanStarted stands on the same rule (#2133).
var staffingActions = map[EngagementAction]bool{
	ActionOfferSent:             true,
	ActionOfferAccepted:         true,
	ActionOfferDeclined:         true,
	ActionOfferSuperseded:       true,
	ActionOfferWithdrawn:        true,
	ActionVisitReassigned:       true,
	ActionContractVoidRequested: true,
	ActionContractVoidDeclined:  true,
	// #1093: who is on call and who cannot be reached is the roster.
	ActionCoverageGapCreated:     true,
	ActionCoverageGapUpdated:     true,
	ActionCoverageGapCleared:     true,
	ActionOnCallNarrowingChanged: true,
	ActionOnCallRuleChanged:      true,
	// #1596: who the Practice put on the birth is the roster.
	ActionDoulaAttached: true,
	// #2596: and who the Practice took off it.
	ActionDoulaTakenOff: true,
	// #1423: the Practice's own audit of an Engagement's mutable facts.
	ActionEngagementReopened:   true,
	ActionKindChanged:          true,
	ActionBirthOutcomeRecorded: true,
	// #2013: the due date is one more of those mutable facts. The Client
	// reads her due date itself on her own care page; the record of who
	// moved it, and from what, is the Practice's.
	ActionDueDateChanged: true,
	// #3870: a Visit's type has no Client word.
	ActionVisitTypeSet: true,
	// #3865: where a Visit happened is there for the Claim, and the Client was there.
	ActionVisitPlaceSet: true,
	// #3931: a handoff note is staff-only.
	ActionHandoffNoteAdded: true,
	// #2066: the Care Plan is staff-only.
	ActionCarePlanEdited: true,
	// #2133: so is the fact that it was started.
	ActionCarePlanStarted: true,
	// #2271: what the Practice paid its Doula is the Practice's own books.
	ActionContractorFeePaid:            true,
	ActionContractorFeePaymentReversed: true,
	// #2279: a refused accept changes nothing of hers.
	ActionPortalInviteRefused: true,
	// #2520: a Draft she has not been sent.
	ActionContractEdited: true,
	ActionContractOpened: true,
	// #2990: the Practice's own record of how an erasure closed a Contract.
	ActionContractVoidedByErasure: true,
	// #2951: and a Staff member's reminder to her, which is the Practice's act.
	ActionContractReminded: true,
	// #3427: the Practice's own record that DoulaCloud emailed her.
	ActionInvoiceNoticeSent: true,
	// #3392: a Superbill draft has not been issued to her.
	ActionSuperbillDraftStarted: true,
	ActionSuperbillDraftDeleted: true,
	// #3397: a void is a correction the Practice makes to its own record.
	ActionSuperbillVoided: true,
	// #3466: who pays, with the member ID sealed in its diff, is the Practice's.
	ActionPayerRecorded: true,
	ActionPayerChanged:  true,
	ActionPayerEnded:    true,
	// #3467: an Eligibility check is the Practice's own business.
	ActionEligibilityChecked: true,
	// #3478: the Owner's statement behind an Invoice is the Practice's own.
	ActionInvoiceMedicaidOverride: true,
	// #3473: a Claim is between the Practice and the payer.
	ActionClaimDrafted:             true,
	ActionClaimDraftDeleted:        true,
	ActionBirthAttestationRecorded: true,
	// #3474: sending a Claim, and what became of it, is the Practice's.
	ActionClaimSubmitted:      true,
	ActionEligibilityOverride: true,
	ActionRemittanceOverride:  true,
	ActionDelayReasonGiven:    true,
	ActionClaimNotSent:        true,
	ActionClaimSendFailed:     true,
	// #3475: what came back for a Claim, and asking for it, is the Practice's.
	ActionClaimFileReceived:  true,
	ActionClaimStatusChecked: true,
	ActionClaimRefiled:       true,
	// #3476: correcting and voiding a Claim is the Practice's.
	ActionClaimCorrected:           true,
	ActionClaimLineChanged:         true,
	ActionClaimCorrectionDiscarded: true,
	ActionClaimVoided:              true,
	ActionClaimPayerChanged:        true,
}

// StaffingActions returns every action GLOSSARY.md's Activity entry keeps
// off a Client's own portal ledger, sorted for a deterministic query
// string -- the same shape as MoneyActions, so a caller building a SQL exclusion
// clause for the Client-portal reader never hand-copies the literal list.
func StaffingActions() []EngagementAction {
	out := make([]EngagementAction, 0, len(staffingActions))
	for a := range staffingActions {
		out = append(out, a)
	}
	slices.Sort(out)
	return out
}

// BirthPlanActions returns every action that names a Birth Plan, sorted
// for a deterministic query string. Unlike StaffingActions, these stay on
// a Client's own ledger while her Engagement offers her a Birth Plan, and
// leave it wherever engagement.OffersBirthPlan is false -- a loss, an
// outcome never learned, a postpartum Engagement (#2219, #2277): GLOSSARY.md
// says that where a Birth Plan does not apply she meets no mention of
// it, and her history is one more place she would. A new Birth Plan
// action belongs here as well as above, or it would name a document she
// cannot open.
func BirthPlanActions() []EngagementAction {
	return []EngagementAction{
		ActionBirthPlanAcknowledged,
		ActionBirthPlanEdited,
		ActionBirthPlanStarted,
	}
}

// AmountDiff is the activity diff shape for a Contract's amount changing:
// ActionContractPriced, ActionContractAmountOverridden and
// ActionContractAmountRepriced all carry it (#1030).
//
// It lives here, beside the actions whose diffs use it, rather than as a
// helper local to contracts_test: contracts and practicerate both write
// this shape and both test it, and practicerate cannot import contracts
// (see practicerate/reprice.go), so activity is the one package all four
// sites already share. The JSON keys are declared once, so a typo reads
// as a compile error rather than a silent zero. practicerate's rateDiff
// is a different shape (a nullable AmountCentsBefore plus a Kind) and
// stays its own type.
type AmountDiff struct {
	AmountCentsBefore int64 `json:"amountCentsBefore"`
	AmountCentsAfter  int64 `json:"amountCentsAfter"`
}
