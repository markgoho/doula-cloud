package activity

import (
	"encoding/json/v2"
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
	// DetailMailing is what a mailing said before and says now, opened from a
	// sealed diff (claim.MailingFacts).
	DetailMailing DetailKind = "mailing"
	// DetailDecline is a declined Offer's reason, read off the Offer itself
	// (activityopen): an entry is never edited, so a copy in its diff would
	// outlive the Client's erasure.
	DetailDecline DetailKind = "decline"
	// DetailSupportPerson is whose access an entry is about, by the name on
	// that person's row now (activityopen).
	DetailSupportPerson DetailKind = "support_person"
)

// Readers is who, of those the subject's own gate lets through, reads an
// action. The zero value is undecided, and neither a Client nor a contractor
// reads it.
type Readers uint8

const (
	everyone Readers = iota + 1
	noContractor
	staffOnly
	insideOnly
)

// Client is whether the Client reads it on her own ledger.
func (r Readers) Client() bool { return r == everyone || r == noContractor }

// Contractor is whether a contractor Doula reads it (ADR-0008's money tier).
func (r Readers) Contractor() bool { return r == everyone || r == staffOnly }

// Kind is what DoulaCloud decides about one action, once: its subject
// kind, its group, what it opens, which of its diff's values a Staff
// reader is given, and whether it is a small change. Record refuses an
// action with no Kind, so no action is written before these are decided.
type Kind struct {
	Subject string
	Readers Readers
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

var targetIDKeys = map[Target]string{
	TargetContract:  DiffKeyContractID,
	TargetInvoice:   DiffKeyInvoiceID,
	TargetVisit:     DiffKeyVisitID,
	TargetSuperbill: DiffKeySuperbillID,
	TargetClaim:     DiffKeyClaimID,
}

// IDKey is the diff key naming the record target's page needs, and empty for
// a target that needs none.
func IDKey(target Target) string { return targetIDKeys[target] }

// checkTargetNamed refuses an entry that does not name the record its action
// opens.
func checkTargetNamed(subjectKind, action string, diff []byte) error {
	kind, _ := KindOf(subjectKind, action)
	key := IDKey(kind.Opens)
	if key == "" {
		return nil
	}
	var fields map[string]any
	if err := json.Unmarshal(diff, &fields); err == nil {
		if id, ok := fields[key].(string); ok && id != "" {
			return nil
		}
	}
	return fmt.Errorf("activity: %q opens a %s and its diff has no %s", action, kind.Opens, key)
}

// KindOf is the Kind of action on a subjectKind subject, and false for an
// action no Kind decides there.
func KindOf(subjectKind, action string) (Kind, bool) {
	k, ok := catalog[action]
	if !ok || k.Subject != subjectKind {
		return Kind{}, false
	}
	return k, true
}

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

func care(readers Readers, opens Target) Kind {
	return Kind{Subject: SubjectEngagement, Readers: readers, Group: GroupCare, Opens: opens}
}

func money(readers Readers, opens Target) Kind {
	return Kind{Subject: SubjectEngagement, Readers: readers, Group: GroupMoney, Opens: opens}
}

func doulas(readers Readers, opens Target) Kind {
	return Kind{Subject: SubjectEngagement, Readers: readers, Group: GroupDoulas, Opens: opens}
}

func clientKind(opens Target) Kind {
	return Kind{Subject: SubjectClient, Readers: staffOnly, Group: GroupCare, Opens: opens}
}

func request() Kind {
	return Kind{Subject: SubjectConsultationRequest, Readers: staffOnly, Group: GroupCare, Opens: TargetConsultationRequest}
}

func member() Kind {
	return Kind{Subject: SubjectMembership, Readers: staffOnly, Group: GroupDoulas, Opens: TargetStaff}
}

func practice(section string) Kind {
	if section == "" {
		return Kind{Subject: SubjectPractice, Readers: staffOnly, Group: GroupPractice, Opens: TargetNothing}
	}
	return Kind{Subject: SubjectPractice, Readers: staffOnly, Group: GroupPractice, Opens: TargetSettings, Section: section}
}

func questions(subject, section string) Kind {
	return Kind{Subject: subject, Readers: staffOnly, Group: GroupPractice, Opens: TargetSettings, Section: section}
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
	SectionWebsite        = "website"
	SectionTimezone       = "timezone"
	SectionOnCall         = "on-call"
	SectionUrgentCalls    = "urgent-calls"
	SectionCareLength     = "care-length"
	SectionBillingDetails = "billing-details"
	SectionClaimCharges   = "claim-charges"
	SectionPayments       = "payments"
	SectionBillingSetup   = "billing-setup"
	SectionRequestLink    = "request-link"
	SectionAssistants     = "assistants"
	SectionDeletion       = "delete"
	SectionMFA            = "mfa"
	SectionAgreement      = "agreement"
	SectionContractTerms  = "contract-template"

	SectionCarePlanQuestions  = "care_plan"
	SectionBirthPlanQuestions = "birth_plan"
	SectionPracticeQuestions  = "client-fields"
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
	string(ActionEngagementCreated):   care(everyone, TargetEngagement).with(DetailCare, "kind"),
	string(ActionEngagementCompleted): care(everyone, TargetEngagement),
	string(ActionEngagementReopened):  care(staffOnly, TargetEngagement),
	string(ActionCarePhaseChanged):    care(everyone, TargetEngagement).orVisit().with(DetailChange, "statusBefore", "statusAfter", DiffKeyCausedBy, DiffKeyVisitScheduledAt),
	string(ActionKindChanged):         care(staffOnly, TargetEngagement).with(DetailChange, "kindBefore", "kindAfter"),
	string(ActionCareLengthChanged):   care(staffOnly, TargetEngagement).with(DetailChange, "careWeeksBefore", "careWeeksAfter"),
	string(ActionDueDateChanged):      care(staffOnly, TargetEngagement).with(DetailChange, "dueDateBefore", "dueDateAfter", "overridden"),
	string(ActionBirthOutcomeRecorded): care(staffOnly, TargetEngagement).with(DetailChange, "birthOutcomeBefore", "birthOutcomeAfter", "pregnancyEndedOnBefore", "pregnancyEndedOnAfter",
		"babiesBefore", "babiesAfter", "babiesBornAliveBefore", "babiesBornAliveAfter"),
	string(ActionVisitLogged):                  care(everyone, TargetVisit).with(DetailDoula, DiffKeyVisitScheduledAt, DiffKeyVisitScheduledEndAt, DiffKeyOverlapAllowed, DiffKeyVisitsAddedTogether, DiffKeyClientEmailed).naming("assignedStaffId"),
	string(ActionVisitReassigned):              care(staffOnly, TargetVisit).with(DetailDoula, DiffKeyOverlapAllowed).naming(DiffKeyAssignedStaffIDBefore, DiffKeyAssignedStaffIDAfter),
	string(ActionVisitRequested):               care(everyone, TargetEngagement),
	string(ActionVisitRequestChanged):          care(everyone, TargetEngagement),
	string(ActionVisitRequestCanceled):         care(everyone, TargetEngagement),
	string(ActionVisitRequestAnswered):         care(everyone, TargetVisit),
	string(ActionVisitRequestClosed):           care(everyone, TargetEngagement),
	string(ActionVisitListItemAdded):           care(everyone, TargetEngagement).orVisit().small(),
	string(ActionVisitListItemChanged):         care(everyone, TargetEngagement).orVisit().small(),
	string(ActionVisitListItemRemoved):         care(everyone, TargetEngagement).orVisit().small(),
	string(ActionVisitListItemDone):            care(everyone, TargetEngagement).orVisit().small(),
	string(ActionVisitScheduled):               care(everyone, TargetVisit).with(DetailChange, "scheduledAtBefore", "scheduledAtAfter", "scheduledEndAtBefore", "scheduledEndAtAfter", DiffKeyOverlapAllowed, DiffKeyClientEmailed),
	string(ActionVisitNotesEdited):             care(everyone, TargetVisit).small(),
	string(ActionVisitTimingRecorded):          care(everyone, TargetVisit).small(),
	string(ActionVisitTypeSet):                 care(staffOnly, TargetVisit).with(DetailChange, "visitTypeBefore", "visitTypeAfter"),
	string(ActionVisitHoursKindSet):            care(staffOnly, TargetVisit).with(DetailChange, "hoursKindBefore", "hoursKindAfter"),
	string(ActionVisitPlaceSet):                care(staffOnly, TargetVisit).with(DetailChange, "placeBefore", "placeAfter"),
	string(ActionHandoffNoteAdded):             care(staffOnly, TargetEngagement),
	string(ActionCarePlanStarted):              care(staffOnly, TargetCarePlan),
	string(ActionCarePlanEdited):               care(staffOnly, TargetCarePlan).small(),
	string(ActionBirthPlanStarted):             care(everyone, TargetBirthPlan),
	string(ActionBirthPlanEdited):              care(everyone, TargetBirthPlan).small(),
	string(ActionBirthPlanAcknowledged):        care(everyone, TargetBirthPlan),
	string(ActionPortalInviteSent):             care(everyone, TargetEngagement),
	string(ActionPortalAccountProvisioned):     care(everyone, TargetEngagement),
	string(ActionPortalAccountLinked):          care(everyone, TargetEngagement),
	string(ActionPortalInviteRefused):          care(staffOnly, TargetEngagement),
	string(ActionPortalAccessEnded):            care(staffOnly, TargetEngagement).with(DetailReason, "reason"),
	string(ActionSupportPersonInvited):         care(everyone, TargetEngagement).with(DetailSupportPerson, DiffKeySeesMessages),
	string(ActionSupportPersonJoined):          care(everyone, TargetEngagement),
	string(ActionSupportPersonMessagesShared):  care(everyone, TargetEngagement).with(DetailSupportPerson),
	string(ActionSupportPersonMessagesStopped): care(everyone, TargetEngagement).with(DetailSupportPerson),
	string(ActionSupportPersonRemoved):         care(everyone, TargetEngagement).with(DetailSupportPerson),
	string(ActionPushNotificationsEnabled):     care(everyone, TargetNothing).small(),
	string(ActionPushNotificationsDisabled):    care(everyone, TargetNothing).small(),

	string(ActionContractCreated):          money(everyone, TargetContract),
	string(ActionContractEdited):           money(staffOnly, TargetContract).small(),
	string(ActionContractSent):             money(everyone, TargetContract),
	string(ActionContractSigned):           money(everyone, TargetContract),
	string(ActionContractOpened):           money(staffOnly, TargetContract).small(),
	string(ActionContractReminded):         money(staffOnly, TargetContract),
	string(ActionContractTakenBack):        money(everyone, TargetContract),
	string(ActionContractVoidedByErasure):  money(staffOnly, TargetNothing),
	string(ActionContractVoided):           money(everyone, TargetContract),
	string(ActionContractVoidRequested):    money(staffOnly, TargetContract),
	string(ActionContractVoidDeclined):     money(staffOnly, TargetContract),
	string(ActionContractPriced):           money(noContractor, TargetContract).with(DetailAmount, "amountCentsAfter"),
	string(ActionContractAmountOverridden): money(noContractor, TargetContract).with(DetailChange, amountChange...),
	string(ActionContractAmountRepriced):   money(noContractor, TargetContract).with(DetailChange, amountChange...),
	string(ActionContractHoursChanged):     money(staffOnly, TargetContract).with(DetailChange, "minutesBefore", "minutesAfter", "overnightMinutesBefore", "overnightMinutesAfter"),
	string(ActionContractHoursAdded):       money(everyone, TargetContract).with(DetailChange, "minutes", "overnightMinutes"),
	string(ActionContractHoursWithdrawn):   money(everyone, TargetContract).with(DetailChange, "minutes", "overnightMinutes"),
	string(ActionContractHoursAgreed):      money(everyone, TargetContract).with(DetailChange, "minutes", "overnightMinutes"),
	string(ActionInvoiceRaised):            money(noContractor, TargetInvoice).with(DetailAmount, keyAmountCents, "dueOn", "part", "parts", "hoursCents", "visits", "reminders"),
	string(ActionInvoicePaid):              money(noContractor, TargetInvoice).with(DetailAmount, keyAmountCents, DiffKeyPaymentMethodType),
	string(ActionInvoiceReceiptDownloaded): money(noContractor, TargetInvoice).small(),
	string(ActionInvoicePDFDownloaded):     money(insideOnly, TargetInvoice).small(),
	string(ActionInvoiceNoticeSent):        money(staffOnly, TargetInvoice).with(DetailChange, "notice").small(),
	string(ActionInvoiceReminded):          money(staffOnly, TargetInvoice),
	string(ActionInvoiceRemindersSet):      money(staffOnly, TargetInvoice).with(DetailChange, "remindersBefore", "remindersAfter"),
	string(ActionInvoiceRemindersStopped):  money(staffOnly, TargetInvoice).small(),
	string(ActionInvoiceVoided):            money(noContractor, TargetInvoice),
	string(ActionInvoiceWrittenOff):        money(noContractor, TargetInvoice),
	string(ActionInvoicePaymentFailed):     money(noContractor, TargetInvoice).with(DetailAmount, DiffKeyPaymentMethodType),
	string(ActionInvoicePaymentProcessing): money(noContractor, TargetInvoice).with(DetailAmount, DiffKeyPaymentMethodType).small(),
	string(ActionPaymentRecorded):          money(noContractor, TargetInvoice).with(DetailAmount, keyAmountCents, "method"),
	string(ActionPaymentReversed):          money(noContractor, TargetInvoice).with(DetailAmount, keyAmountCents, "method"),
	string(ActionPaymentRefunded):          money(noContractor, TargetInvoice).with(DetailAmount, keyAmountCents, "method", "origin"),
	string(ActionPaymentRefundFailed):      money(noContractor, TargetInvoice).with(DetailAmount, keyAmountCents),
	string(ActionSuperbillDraftStarted):    money(insideOnly, TargetSuperbill),
	string(ActionSuperbillDraftDeleted):    money(insideOnly, TargetSuperbill),
	string(ActionSuperbillIssued):          money(noContractor, TargetSuperbill).with(DetailAmount, "totalCents"),
	string(ActionSuperbillDownloaded):      money(noContractor, TargetSuperbill).small(),
	string(ActionSuperbillVoided):          money(insideOnly, TargetSuperbill).with(DetailReason),
	string(ActionPayerRecorded):            money(staffOnly, TargetEngagement).with(DetailPayer),
	string(ActionPayerChanged):             money(staffOnly, TargetEngagement).with(DetailPayer),
	string(ActionPayerEnded):               money(staffOnly, TargetEngagement).with(DetailPayer),
	string(ActionClaimDrafted):             money(staffOnly, TargetClaim),
	string(ActionClaimDraftDeleted):        money(staffOnly, TargetClaim),
	string(ActionBirthAttestationRecorded): money(staffOnly, TargetClaim),
	string(ActionClaimSubmitted):           money(staffOnly, TargetClaim),
	string(ActionEligibilityOverride):      money(staffOnly, TargetEngagement),
	string(ActionRemittanceOverride):       money(staffOnly, TargetClaim),
	string(ActionDelayReasonGiven):         money(staffOnly, TargetClaim),
	string(ActionClaimMailed):              money(staffOnly, TargetClaim),
	string(ActionClaimMailingCorrected):    money(staffOnly, TargetClaim).with(DetailMailing),
	string(ActionReviewCauseStated):        money(staffOnly, TargetClaim),
	string(ActionClaimExceptionStated):     money(staffOnly, TargetClaim),
	string(ActionClaimNotSent):             money(staffOnly, TargetClaim),
	string(ActionClaimSendFailed):          money(staffOnly, TargetClaim),
	string(ActionClaimSendArrived):         money(staffOnly, TargetClaim),
	string(ActionClaimFileReceived):        money(staffOnly, TargetClaim).small(),
	string(ActionClaimStatusChecked):       money(staffOnly, TargetClaim).small(),
	string(ActionClaimRefiled):             money(staffOnly, TargetClaim),
	string(ActionClaimCorrected):           money(staffOnly, TargetClaim),
	string(ActionClaimLineChanged):         money(staffOnly, TargetClaim).small(),
	string(ActionClaimCorrectionDiscarded): money(staffOnly, TargetClaim),
	string(ActionClaimVoided):              money(staffOnly, TargetClaim),
	string(ActionClaimPayerAnswerRecorded): money(staffOnly, TargetClaim),
	string(ActionClaimPaperAnswerRecorded): money(staffOnly, TargetClaim),
	string(ActionClaimReviewAsked):         money(staffOnly, TargetClaim),
	string(ActionClaimReviewAnswered):      money(staffOnly, TargetClaim),
	string(ActionClaimPayerChanged):        money(staffOnly, TargetClaim),
	string(ActionClaimVisitsRemoved):       money(staffOnly, TargetClaim),
	string(ActionEligibilityChecked):       money(staffOnly, TargetEngagement).with(DetailPayer),
	string(ActionInvoiceMedicaidOverride):  money(insideOnly, TargetNothing).with(DetailChange, "service"),

	string(ActionDoulaAttached):                doulas(staffOnly, TargetEngagement).naming(DiffKeyAttachedStaffID),
	string(ActionDoulaTakenOff):                doulas(staffOnly, TargetEngagement).naming(DiffKeyAttachedStaffID),
	string(ActionDoulaCantDo):                  doulas(staffOnly, TargetEngagement).naming(DiffKeyAttachedStaffID),
	string(ActionDoulaCantDoTakenBack):         doulas(staffOnly, TargetEngagement).naming(DiffKeyAttachedStaffID),
	string(ActionDoulaKeptOn):                  doulas(staffOnly, TargetEngagement).naming(DiffKeyAttachedStaffID),
	string(ActionOnCallNarrowingChanged):       doulas(staffOnly, TargetEngagement).with(DetailChange, keyAfter).naming(DiffKeyAttachedStaffID),
	string(ActionOnCallRuleChanged):            doulas(staffOnly, TargetEngagement).with(DetailChange, keyBefore, keyAfter),
	string(ActionCoverageGapCreated):           doulas(staffOnly, TargetEngagement).with(DetailGap, keyAfter),
	string(ActionCoverageGapUpdated):           doulas(staffOnly, TargetEngagement).with(DetailGap, keyBefore, keyAfter),
	string(ActionCoverageGapCleared):           doulas(staffOnly, TargetEngagement).with(DetailGap, keyBefore),
	string(ActionOfferSent):                    doulas(staffOnly, TargetOffers).naming(DiffKeyAttachedStaffID),
	string(ActionOfferAccepted):                doulas(staffOnly, TargetOffers).naming(DiffKeyAttachedStaffID),
	string(ActionOfferDeclined):                doulas(staffOnly, TargetOffers).with(DetailDecline),
	string(ActionOfferSuperseded):              doulas(staffOnly, TargetOffers).naming(DiffKeyAttachedStaffID),
	string(ActionOfferWithdrawn):               doulas(staffOnly, TargetOffers).with(DetailReason, "reason"),
	string(ActionOfferAvailable):               doulas(staffOnly, TargetOffers),
	string(ActionOfferNoLongerAvailable):       doulas(staffOnly, TargetOffers).with(DetailDecline),
	string(ActionOfferBooked):                  doulas(staffOnly, TargetOffers).with(DetailChange, "familyPick").naming(DiffKeyAttachedStaffID),
	string(ActionOfferShownToFamily):           doulas(insideOnly, TargetOffers).naming(DiffKeyAttachedStaffID),
	string(ActionOfferHiddenFromFamily):        doulas(insideOnly, TargetOffers).naming(DiffKeyAttachedStaffID),
	string(ActionFamilyMetDoula):               doulas(insideOnly, TargetOffers).with(DetailChange, "familyMetOnBefore", "familyMetOnAfter").naming(DiffKeyAttachedStaffID),
	string(ActionFamilyPickNewDay):             doulas(insideOnly, TargetOffers).with(DetailChange, "familyDecidesByBefore", "familyDecidesByAfter"),
	string(ActionDoulaPicked):                  doulas(noContractor, TargetOffers).naming(DiffKeyAttachedStaffID),
	string(ActionContractorFeePaid):            doulas(insideOnly, TargetDoulaFees).naming(DiffKeyAttachedStaffID),
	string(ActionContractorFeePaymentReversed): doulas(insideOnly, TargetDoulaFees).naming(DiffKeyAttachedStaffID),

	"created":                                clientKind(TargetClient),
	"updated":                                clientKind(TargetClient).small(),
	"merged":                                 clientKind(TargetClient),
	"absorbed":                               clientKind(TargetClient),
	"erased":                                 clientKind(TargetNothing),
	"erasure_finished":                       clientKind(TargetNothing),
	"erasure_notice_given":                   clientKind(TargetNothing),
	"note_added":                             clientKind(TargetClient),
	"note_changed":                           clientKind(TargetClient).small(),
	"note_removed":                           clientKind(TargetClient),
	"telehealth_consent_recorded":            clientKind(TargetClient),
	"written_recommendation_recorded":        clientKind(TargetClient),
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
	string(ActionCertificationStatementRemoved):  member(),
	string(ActionPictureAdded):                   member().small(),
	string(ActionPictureChanged):                 member().small(),
	string(ActionPictureRemoved):                 member().small(),
	string(ActionPhoneAdded):                     member().small(),
	string(ActionPhoneChanged):                   member().small(),
	string(ActionPhoneRemoved):                   member().small(),
	string(ActionColorChanged):                   member().small(),

	string(ActionStripeConnectFormReturned):           practice(SectionPayments),
	string(ActionStripeConnectNudgeRequested):         practice(SectionPayments),
	string(ActionPaymentTermsChanged):                 practice(SectionPayments).with(DetailChange, "netDaysBefore", "netDaysAfter"),
	string(ActionBillingModeChanged):                  practice(SectionPayments),
	string(ActionPracticeRateChanged):                 practice(SectionRates).with(DetailChange, "kind", "amountCentsBefore", "amountCentsAfter", "minutesBefore", "minutesAfter"),
	string(ActionPracticeNameChanged):                 practice(SectionName).with(DetailChange, "nameBefore", "nameAfter"),
	string(ActionPracticeWebsiteChanged):              practice(SectionWebsite),
	string(ActionPracticeTimezoneChanged):             practice(SectionTimezone).with(DetailChange, "timezoneBefore", "timezoneAfter"),
	string(ActionPracticeOnCallChanged):               practice(SectionOnCall).with(DetailChange, keyBefore, keyAfter),
	string(ActionPracticeCareLengthChanged):           practice(SectionCareLength).with(DetailChange, "birthWeeksBefore", "birthWeeksAfter", "postpartumWeeksBefore", "postpartumWeeksAfter"),
	string(ActionPracticeUrgentCallsChanged):          practice(SectionUrgentCalls).with(DetailChange, "phoneBefore", "phoneAfter", "lineBefore", "lineAfter"),
	string(ActionPracticeBillingDetailsChanged):       practice(SectionBillingDetails),
	string(ActionPracticeClaimChargesChanged):         practice(SectionClaimCharges),
	string(ActionPracticeContractTermsChanged):        practice(SectionContractTerms).with(DetailChange, DiffKeyAssistant),
	string(ActionPracticeDataExported):                practice(""),
	string(ActionCarePlanQuestionsChanged):            questions(SubjectPlanTemplate, SectionCarePlanQuestions).with(DetailChange, DiffKeyAssistant),
	string(ActionBirthPlanQuestionsChanged):           questions(SubjectPlanTemplate, SectionBirthPlanQuestions).with(DetailChange, DiffKeyAssistant),
	string(ActionPracticeQuestionsChanged):            questions(SubjectClientFieldTemplate, SectionPracticeQuestions),
	string(ActionInvoicesExported):                    practice("").with(DetailExport),
	string(ActionClientsExported):                     practice("").with(DetailExport),
	string(ActionContractsExported):                   practice("").with(DetailExport),
	string(ActionPracticeDeletionRequested):           practice(SectionDeletion),
	string(ActionPracticeDeletionRestored):            practice(SectionDeletion),
	string(ActionPracticeDeletionFinalized):           practice(""),
	string(ActionTermsAccepted):                       practice(""),
	string(ActionSecondFactorRefused):                 practice(""),
	string(ActionMFARequiredEnabled):                  practice(SectionMFA),
	string(ActionMFARequiredDisabled):                 practice(SectionMFA),
	string(ActionWelcomeCreditsEmailSent):             practice(""),
	string(ActionCreditsRefunded):                     practice(""),
	string(ActionCreditDisputeOpened):                 practice("").with(DetailAmount, keyAmountCents),
	string(ActionCreditDisputeWon):                    practice("").with(DetailAmount, keyAmountCents),
	string(ActionCreditDisputeLost):                   practice("").with(DetailAmount, keyAmountCents),
	string(ActionFoundingGrantIssued):                 practice(""),
	string(ActionStaffInvited):                        practice(""),
	string(ActionStaffInvitationResent):               practice(""),
	string(ActionStaffInvitationChanged):              practice("").with(DetailChange, "roles", "employmentType"),
	string(ActionStaffInvitationRevoked):              practice(""),
	string(ActionRequestLinkTurnedOn):                 practice(SectionRequestLink),
	string(ActionRequestLinkTurnedOff):                practice(SectionRequestLink),
	string(ActionAssistantConnected):                  practice(SectionAssistants).with(DetailChange, DiffKeyAssistant),
	string(ActionAssistantDisconnected):               practice(SectionAssistants).with(DetailChange, DiffKeyAssistant).naming(DiffKeyConnectedStaffID),
	string(ActionAssistantsTurnedOff):                 practice(SectionAssistants),
	string(ActionAssistantsTurnedOn):                  practice(SectionAssistants),
	string(ActionAssistantSuggested):                  practice(SectionAssistants).with(DetailChange, DiffKeyAssistant, DiffKeyTarget).small(),
	string(ActionAssistantSuggestionDiscarded):        practice(SectionAssistants).with(DetailChange, DiffKeyAssistant, DiffKeyTarget),
	string(ActionBAAAccepted):                         practice(SectionAgreement),
	string(ActionSigningConsentWithdrawn):             practice(""),
	string(ActionConsentWithdrawalSent):               practice(SectionAgreement),
	string(ActionConsentReturnSent):                   practice(SectionAgreement),
	string(ActionPayerEnrollmentRequested):            practice(SectionBillingSetup),
	string(ActionPayerEnrollmentStatusChanged):        practice(SectionBillingSetup),
	string(ActionEnrollmentTaskAssigned):              practice(SectionBillingSetup),
	string(ActionEnrollmentTaskUploaded):              practice(SectionBillingSetup),
	string(ActionEnrollmentTaskClosed):                practice(SectionBillingSetup),
	string(ActionNPIChecked):                          practice(SectionBillingSetup),
	string(ActionNPICheckAccepted):                    practice(SectionBillingSetup),
	string(ActionGroupCertificationStatementRecorded): practice(SectionBillingSetup),
	string(ActionGroupCertificationStatementRemoved):  practice(SectionBillingSetup),
}
