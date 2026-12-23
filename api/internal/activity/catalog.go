package activity

import (
	"fmt"
	"maps"
	"slices"
)

// Group is the kind of work an entry belongs to, as the Practice's
// Activity page and an Engagement's ledger filter by it (#2755, #3623).
type Group string

// The four groups.
const (
	GroupCare     Group = "care"
	GroupMoney    Group = "money"
	GroupDoulas   Group = "doulas"
	GroupPractice Group = "practice"
)

// Groups is every Group, in the order a screen offers them.
var Groups = []Group{GroupCare, GroupMoney, GroupDoulas, GroupPractice}

// Target is the kind of thing an entry opens (#3623): what it is, never
// its address, which the app owns. activityopen decides, per reader,
// whether this one opens at all.
type Target string

// The things an entry opens; each but TargetNothing names a read in
// activityopen's routes.
const (
	// TargetNothing is an entry decided to open nothing: a download, an
	// erasure, a sign-in fact.
	TargetNothing             Target = "nothing"
	TargetEngagement          Target = "engagement"
	TargetContract            Target = "contract"
	TargetInvoice             Target = "invoice"
	TargetVisit               Target = "visit"
	TargetOffers              Target = "offers"
	TargetDoulaFees           Target = "doula_fees"
	TargetSuperbill           Target = "superbill"
	TargetClaim               Target = "claim"
	TargetCarePlan            Target = "care_plan"
	TargetBirthPlan           Target = "birth_plan"
	TargetClient              Target = "client"
	TargetConsultationRequest Target = "consultation_request"
	TargetStaff               Target = "staff"
	TargetSettings            Target = "settings"
)

// DetailKind is the kind of structured detail an entry carries beside its
// action (#3623): which values, never a sentence. The app words it.
type DetailKind string

// The kinds of detail; DetailNone carries none.
const (
	DetailNone   DetailKind = ""
	DetailAmount DetailKind = "amount"
	DetailChange DetailKind = "change"
	DetailDoula  DetailKind = "doula"
	DetailCare   DetailKind = "care"
	DetailExport DetailKind = "export"
	DetailReason DetailKind = "reason"
	DetailGap    DetailKind = "gap"
	// DetailPayer is who pays, opened from a sealed diff (engagement.PayerFacts).
	DetailPayer DetailKind = "payer"
	// DetailDecline is a declined Offer's reason, read off the Offer itself
	// (activityopen): an entry is never edited, so a copy in its diff would
	// outlive the Client's erasure.
	DetailDecline DetailKind = "decline"
)

// Kind is what DoulaCloud decides about one action, once: its subject
// kind, its group, what it opens, which of its diff's values a Staff
// reader is given, and whether it is a small change. Record refuses an
// action with no Kind, so no action is written before these are decided.
type Kind struct {
	Subject string
	Group   Group
	Opens   Target
	// OpensVisit has an entry whose diff names a Visit open that Visit in
	// place of Opens.
	OpensVisit bool
	// Section names the settings page a TargetSettings entry opens.
	Section string
	Detail  DetailKind
	// Values are the diff keys copied into the detail. Doulas are the diff
	// keys holding a staff id, copied and named.
	Values []string
	Doulas []string
	// Small is an edit that folds into a run of the same edit by the same
	// person to the same thing on the same day, and is no moment on a
	// Client's page.
	Small bool
}

// ClientPage is whether an entry is one of a Client's moments: about her
// care or her record, and not a small change.
func (k Kind) ClientPage() bool {
	return (k.Subject == SubjectEngagement || k.Subject == SubjectClient) && !k.Small
}

// KindOf is the Kind of action on a subjectKind subject, and false for an
// action no Kind decides there.
func KindOf(subjectKind, action string) (Kind, bool) {
	if subjectKind == SubjectPlanTemplate || subjectKind == SubjectClientFieldTemplate {
		if action != templateChanged {
			return Kind{}, false
		}
		return Kind{Subject: subjectKind, Group: GroupPractice, Opens: TargetNothing}, true
	}
	k, ok := catalog[action]
	if !ok || k.Subject != subjectKind {
		return Kind{}, false
	}
	return k, true
}

// templateChanged is the one action a Plan Template or a Client field
// template records (templatefield.RecordChange). Those subjects have no
// reader yet (activitygate), so they stand outside catalog and its
// action-keyed table, where "updated" is a Client record's.
const templateChanged = "updated"

// Actions is every action the catalog decides, sorted.
func Actions() []string {
	return slices.Sorted(maps.Keys(catalog))
}

// ActionsWhere is every action whose Kind keep holds, sorted.
func ActionsWhere(keep func(Kind) bool) []string {
	var out []string
	for _, a := range Actions() {
		if keep(catalog[a]) {
			out = append(out, a)
		}
	}
	return out
}

// checkDecided refuses an action written with no Kind, or under a subject
// kind its Kind does not name.
func checkDecided(subjectKind, action string) error {
	if _, ok := KindOf(subjectKind, action); !ok {
		return fmt.Errorf("activity: %q on a %s has no Kind in catalog.go", action, subjectKind)
	}
	return nil
}

func care(opens Target) Kind { return Kind{Subject: SubjectEngagement, Group: GroupCare, Opens: opens} }
func money(opens Target) Kind {
	return Kind{Subject: SubjectEngagement, Group: GroupMoney, Opens: opens}
}
func doulas(opens Target) Kind {
	return Kind{Subject: SubjectEngagement, Group: GroupDoulas, Opens: opens}
}

func clientKind(opens Target) Kind {
	return Kind{Subject: SubjectClient, Group: GroupCare, Opens: opens}
}

func request() Kind {
	return Kind{Subject: SubjectConsultationRequest, Group: GroupCare, Opens: TargetConsultationRequest}
}

func member() Kind {
	return Kind{Subject: SubjectMembership, Group: GroupDoulas, Opens: TargetStaff}
}

func practice(section string) Kind {
	if section == "" {
		return Kind{Subject: SubjectPractice, Group: GroupPractice, Opens: TargetNothing}
	}
	return Kind{Subject: SubjectPractice, Group: GroupPractice, Opens: TargetSettings, Section: section}
}

func (k Kind) with(detail DetailKind, values ...string) Kind {
	k.Detail = detail
	k.Values = values
	return k
}

func (k Kind) naming(doulas ...string) Kind {
	if k.Detail == DetailNone {
		k.Detail = DetailDoula
	}
	k.Doulas = doulas
	return k
}

func (k Kind) orVisit() Kind {
	k.OpensVisit = true
	return k
}

func (k Kind) small() Kind {
	k.Small = true
	return k
}

// The settings pages a Practice entry opens, as the app names them.
const (
	SectionRates          = "rates"
	SectionName           = "name"
	SectionTimezone       = "timezone"
	SectionOnCall         = "on-call"
	SectionUrgentCalls    = "urgent-calls"
	SectionBillingDetails = "billing-details"
	SectionClaimCharges   = "claim-charges"
	SectionPayments       = "payments"
	SectionBillingSetup   = "billing-setup"
	SectionRequestLink    = "request-link"
	SectionDeletion       = "delete"
	SectionMFA            = "mfa"
	SectionAgreement      = "agreement"
)

const (
	keyAmountCents = "amountCents"
	keyBefore      = "before"
	keyAfter       = "after"
)

var amountChange = []string{"amountCentsBefore", "amountCentsAfter"}

// catalog is every action DoulaCloud writes, and what it is (#3623). A new
// action is added here in the same change that writes it, or Record
// refuses it.
var catalog = map[string]Kind{
	string(ActionEngagementCreated):         care(TargetEngagement).with(DetailCare, "kind"),
	string(ActionEngagementCompleted):       care(TargetEngagement),
	string(ActionEngagementReopened):        care(TargetEngagement),
	string(ActionCarePhaseChanged):          care(TargetEngagement).orVisit().with(DetailChange, "statusBefore", "statusAfter", DiffKeyCausedBy, DiffKeyVisitScheduledAt),
	string(ActionKindChanged):               care(TargetEngagement).with(DetailChange, "kindBefore", "kindAfter"),
	string(ActionDueDateChanged):            care(TargetEngagement).with(DetailChange, "dueDateBefore", "dueDateAfter"),
	string(ActionBirthOutcomeRecorded):      care(TargetEngagement).with(DetailChange, "birthOutcomeBefore", "birthOutcomeAfter", "pregnancyEndedOnBefore", "pregnancyEndedOnAfter"),
	string(ActionVisitLogged):               care(TargetVisit).with(DetailDoula, DiffKeyVisitScheduledAt, DiffKeyVisitScheduledEndAt, DiffKeyOverlapAllowed, DiffKeyVisitsAddedTogether).naming("assignedStaffId"),
	string(ActionVisitReassigned):           care(TargetVisit).with(DetailDoula, DiffKeyOverlapAllowed).naming(DiffKeyAssignedStaffIDBefore, DiffKeyAssignedStaffIDAfter),
	string(ActionVisitRequested):            care(TargetEngagement),
	string(ActionVisitRequestChanged):       care(TargetEngagement),
	string(ActionVisitRequestCanceled):      care(TargetEngagement),
	string(ActionVisitRequestAnswered):      care(TargetVisit),
	string(ActionVisitRequestClosed):        care(TargetEngagement),
	string(ActionVisitListItemAdded):        care(TargetEngagement).orVisit().small(),
	string(ActionVisitListItemChanged):      care(TargetEngagement).orVisit().small(),
	string(ActionVisitListItemRemoved):      care(TargetEngagement).orVisit().small(),
	string(ActionVisitListItemDone):         care(TargetEngagement).orVisit().small(),
	string(ActionVisitScheduled):            care(TargetVisit).with(DetailChange, "scheduledAtBefore", "scheduledAtAfter", "scheduledEndAtBefore", "scheduledEndAtAfter", DiffKeyOverlapAllowed),
	string(ActionVisitNotesEdited):          care(TargetVisit).small(),
	string(ActionVisitTimingRecorded):       care(TargetVisit).small(),
	string(ActionVisitTypeSet):              care(TargetVisit).with(DetailChange, "visitTypeBefore", "visitTypeAfter"),
	string(ActionVisitPlaceSet):             care(TargetVisit).with(DetailChange, "placeBefore", "placeAfter"),
	string(ActionHandoffNoteAdded):          care(TargetEngagement),
	string(ActionCarePlanStarted):           care(TargetCarePlan),
	string(ActionCarePlanEdited):            care(TargetCarePlan).small(),
	string(ActionBirthPlanStarted):          care(TargetBirthPlan),
	string(ActionBirthPlanEdited):           care(TargetBirthPlan).small(),
	string(ActionBirthPlanAcknowledged):     care(TargetBirthPlan),
	string(ActionPortalInviteSent):          care(TargetEngagement),
	string(ActionPortalAccountProvisioned):  care(TargetEngagement),
	string(ActionPortalAccountLinked):       care(TargetEngagement),
	string(ActionPortalInviteRefused):       care(TargetEngagement),
	string(ActionPushNotificationsEnabled):  care(TargetNothing).small(),
	string(ActionPushNotificationsDisabled): care(TargetNothing).small(),

	string(ActionContractCreated):          money(TargetContract),
	string(ActionContractEdited):           money(TargetContract).small(),
	string(ActionContractSent):             money(TargetContract),
	string(ActionContractSigned):           money(TargetContract),
	string(ActionContractOpened):           money(TargetContract).small(),
	string(ActionContractReminded):         money(TargetContract),
	string(ActionContractVoidedByErasure):  money(TargetNothing),
	string(ActionContractVoided):           money(TargetContract),
	string(ActionContractVoidRequested):    money(TargetContract),
	string(ActionContractVoidDeclined):     money(TargetContract),
	string(ActionContractPriced):           money(TargetContract).with(DetailAmount, "amountCentsAfter"),
	string(ActionContractAmountOverridden): money(TargetContract).with(DetailChange, amountChange...),
	string(ActionContractAmountRepriced):   money(TargetContract).with(DetailChange, amountChange...),
	string(ActionInvoiceRaised):            money(TargetInvoice).with(DetailAmount, keyAmountCents, "dueOn", "part", "parts"),
	string(ActionInvoicePaid):              money(TargetInvoice).with(DetailAmount, keyAmountCents, DiffKeyPaymentMethodType),
	string(ActionInvoiceNoticeSent):        money(TargetInvoice).with(DetailChange, "notice").small(),
	string(ActionInvoiceVoided):            money(TargetInvoice),
	string(ActionInvoiceWrittenOff):        money(TargetInvoice),
	string(ActionInvoicePaymentFailed):     money(TargetInvoice).with(DetailAmount, DiffKeyPaymentMethodType),
	string(ActionInvoicePaymentProcessing): money(TargetInvoice).with(DetailAmount, DiffKeyPaymentMethodType).small(),
	string(ActionPaymentRecorded):          money(TargetInvoice).with(DetailAmount, keyAmountCents, "method"),
	string(ActionPaymentReversed):          money(TargetInvoice).with(DetailAmount, keyAmountCents, "method"),
	string(ActionPaymentRefunded):          money(TargetInvoice).with(DetailAmount, keyAmountCents, "origin"),
	string(ActionSuperbillDraftStarted):    money(TargetSuperbill),
	string(ActionSuperbillDraftDeleted):    money(TargetSuperbill),
	string(ActionSuperbillIssued):          money(TargetSuperbill).with(DetailAmount, "totalCents"),
	string(ActionSuperbillDownloaded):      money(TargetSuperbill).small(),
	string(ActionSuperbillVoided):          money(TargetSuperbill).with(DetailReason),
	string(ActionPayerRecorded):            money(TargetEngagement).with(DetailPayer),
	string(ActionPayerChanged):             money(TargetEngagement).with(DetailPayer),
	string(ActionPayerEnded):               money(TargetEngagement).with(DetailPayer),
	string(ActionClaimDrafted):             money(TargetClaim),
	string(ActionClaimDraftDeleted):        money(TargetClaim),
	string(ActionBirthAttestationRecorded): money(TargetClaim),
	string(ActionClaimSubmitted):           money(TargetClaim),
	string(ActionEligibilityOverride):      money(TargetEngagement),
	string(ActionRemittanceOverride):       money(TargetClaim),
	string(ActionDelayReasonGiven):         money(TargetClaim),
	string(ActionClaimNotSent):             money(TargetClaim),
	string(ActionClaimSendFailed):          money(TargetClaim),
	string(ActionClaimFileReceived):        money(TargetClaim).small(),
	string(ActionClaimStatusChecked):       money(TargetClaim).small(),
	string(ActionClaimRefiled):             money(TargetClaim),
	string(ActionClaimCorrected):           money(TargetClaim),
	string(ActionClaimLineChanged):         money(TargetClaim).small(),
	string(ActionClaimCorrectionDiscarded): money(TargetClaim),
	string(ActionClaimVoided):              money(TargetClaim),
	string(ActionClaimPayerChanged):        money(TargetClaim),
	string(ActionEligibilityChecked):       money(TargetEngagement).with(DetailPayer),
	string(ActionInvoiceMedicaidOverride):  money(TargetNothing).with(DetailChange, "service"),

	string(ActionDoulaAttached):                doulas(TargetEngagement).naming(DiffKeyAttachedStaffID),
	string(ActionDoulaTakenOff):                doulas(TargetEngagement).naming(DiffKeyAttachedStaffID),
	string(ActionOnCallNarrowingChanged):       doulas(TargetEngagement).with(DetailChange, keyAfter).naming(DiffKeyAttachedStaffID),
	string(ActionOnCallRuleChanged):            doulas(TargetEngagement).with(DetailChange, keyBefore, keyAfter),
	string(ActionCoverageGapCreated):           doulas(TargetEngagement).with(DetailGap, keyAfter),
	string(ActionCoverageGapUpdated):           doulas(TargetEngagement).with(DetailGap, keyBefore, keyAfter),
	string(ActionCoverageGapCleared):           doulas(TargetEngagement).with(DetailGap, keyBefore),
	string(ActionOfferSent):                    doulas(TargetOffers).naming(DiffKeyAttachedStaffID),
	string(ActionOfferAccepted):                doulas(TargetOffers).naming(DiffKeyAttachedStaffID),
	string(ActionOfferDeclined):                doulas(TargetOffers).with(DetailDecline),
	string(ActionOfferSuperseded):              doulas(TargetOffers).naming(DiffKeyAttachedStaffID),
	string(ActionOfferWithdrawn):               doulas(TargetOffers).naming(DiffKeyAttachedStaffID),
	string(ActionContractorFeePaid):            doulas(TargetDoulaFees).naming(DiffKeyAttachedStaffID),
	string(ActionContractorFeePaymentReversed): doulas(TargetDoulaFees).naming(DiffKeyAttachedStaffID),

	"created":                                clientKind(TargetClient),
	"updated":                                clientKind(TargetClient).small(),
	"merged":                                 clientKind(TargetClient),
	"absorbed":                               clientKind(TargetClient),
	"erased":                                 clientKind(TargetNothing),
	"erasure_finished":                       clientKind(TargetNothing),
	"note_added":                             clientKind(TargetClient),
	"note_changed":                           clientKind(TargetClient).small(),
	"note_removed":                           clientKind(TargetClient),
	string(ActionPortalSignInAddressChanged): clientKind(TargetClient),
	string(ActionPortalSessionsEnded):        clientKind(TargetNothing).small(),

	string(ActionConsultationRequestReceived):    request(),
	string(ActionConsultationRequestAdded):       request(),
	string(ActionConsultationRequestDismissed):   request().with(DetailReason, "reason"),
	string(ActionConsultationRequestExpired):     request(),
	string(ActionConsultationRequestReplied):     request(),
	string(ActionConsultationRequestReplyUndone): request(),

	string(ActionMembershipJoined):               member(),
	string(ActionRolesChanged):                   member().with(DetailChange, "roles"),
	string(ActionEmploymentTypeChanged):          member().with(DetailChange, "employmentType"),
	string(ActionMembershipRemoved):              member(),
	string(ActionSessionsEnded):                  member().small(),
	string(ActionSecondFactorCleared):            member(),
	string(ActionCredentialsChanged):             member().small(),
	string(ActionProgramEnrollmentRecorded):      member(),
	string(ActionCertificationStatementRecorded): member(),
	string(ActionPictureAdded):                   member().small(),
	string(ActionPictureChanged):                 member().small(),
	string(ActionPictureRemoved):                 member().small(),

	string(ActionStripeConnectFormReturned):     practice(SectionPayments),
	string(ActionStripeConnectNudgeRequested):   practice(SectionPayments),
	string(ActionPaymentTermsChanged):           practice(SectionPayments).with(DetailChange, "netDaysBefore", "netDaysAfter"),
	string(ActionBillingModeChanged):            practice(SectionPayments),
	string(ActionPracticeRateChanged):           practice(SectionRates).with(DetailChange, "kind", "amountCentsBefore", "amountCentsAfter"),
	string(ActionPracticeNameChanged):           practice(SectionName).with(DetailChange, "nameBefore", "nameAfter"),
	string(ActionPracticeTimezoneChanged):       practice(SectionTimezone).with(DetailChange, "timezoneBefore", "timezoneAfter"),
	string(ActionPracticeOnCallChanged):         practice(SectionOnCall),
	string(ActionPracticeUrgentCallsChanged):    practice(SectionUrgentCalls).with(DetailChange, "phoneBefore", "phoneAfter", "lineBefore", "lineAfter"),
	string(ActionPracticeBillingDetailsChanged): practice(SectionBillingDetails),
	string(ActionPracticeClaimChargesChanged):   practice(SectionClaimCharges),
	string(ActionPracticeDataExported):          practice(""),
	string(ActionInvoicesExported):              practice("").with(DetailExport),
	string(ActionClientsExported):               practice("").with(DetailExport),
	string(ActionContractsExported):             practice("").with(DetailExport),
	string(ActionPracticeDeletionRequested):     practice(SectionDeletion),
	string(ActionPracticeDeletionRestored):      practice(SectionDeletion),
	string(ActionPracticeDeletionFinalized):     practice(""),
	string(ActionTermsAccepted):                 practice(""),
	string(ActionSecondFactorRefused):           practice(""),
	string(ActionMFARequiredEnabled):            practice(SectionMFA),
	string(ActionMFARequiredDisabled):           practice(SectionMFA),
	string(ActionWelcomeCreditsEmailSent):       practice(""),
	string(ActionCreditsRefunded):               practice(""),
	string(ActionFoundingGrantIssued):           practice(""),
	string(ActionStaffInvited):                  practice(""),
	string(ActionStaffInvitationResent):         practice(""),
	string(ActionStaffInvitationChanged):        practice("").with(DetailChange, "roles", "employmentType"),
	string(ActionStaffInvitationRevoked):        practice(""),
	string(ActionRequestLinkTurnedOn):           practice(SectionRequestLink),
	string(ActionRequestLinkTurnedOff):          practice(SectionRequestLink),
	string(ActionBAAAccepted):                   practice(SectionAgreement),
	string(ActionSigningConsentWithdrawn):       practice(""),
	string(ActionConsentWithdrawalSent):         practice(SectionAgreement),
	string(ActionConsentReturnSent):             practice(SectionAgreement),
	string(ActionPayerEnrollmentRequested):      practice(SectionBillingSetup),
	string(ActionPayerEnrollmentStatusChanged):  practice(SectionBillingSetup),
	string(ActionEnrollmentTaskAssigned):        practice(SectionBillingSetup),
	string(ActionEnrollmentTaskUploaded):        practice(SectionBillingSetup),
	string(ActionEnrollmentTaskClosed):          practice(SectionBillingSetup),
}
