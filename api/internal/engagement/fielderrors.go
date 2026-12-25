package engagement

// The sentences this package puts in APIError.Details (#488), following
// the GOV.UK rules app/src/lib/formErrors.ts is already gated on and
// apierr's TestDetailsWording holds this side to.
//
// Each one is the sentence the client's own check already shows for that
// control, on the reasoning formErrors.ts's module comment gives: the
// same refusal has to read the same way wherever it happens.

// fieldPregnancyEndedOn is the pregnancyEndedOn json tag, which three
// of the birth-outcome refusals key their Details under.
const fieldPregnancyEndedOn = "pregnancyEndedOn"

const (
	// MsgStatusUnknown is the status field on the transition endpoint.
	// Nobody reaches it from the Engagement page, whose only two paths
	// are named buttons; it is here for a caller that sent its own body,
	// and it still names the field.
	MsgStatusUnknown = "Choose whether this care is active or completed"
	// MsgEndingReasonNeeded is the endingReason field on the completion
	// form -- the same sentence that form's own check shows.
	MsgEndingReasonNeeded = "Select why care is ending"
	// MsgBirthOutcomeUnknown is the birthOutcome field on the birth
	// outcome form, matching its own client-side check.
	MsgBirthOutcomeUnknown = "Select what happened to the pregnancy"
	// MsgKindUnknown is the kind field on the kind-change endpoint (#874).
	// Nobody reaches it from the Engagement hub, whose control offers only
	// the other of the two kinds as a named button; it is here for a
	// caller that sent its own body, the same reasoning MsgStatusUnknown
	// gives for its own control.
	MsgKindUnknown = "Choose whether this care is for birth or postpartum care"
	// MsgDueDateMalformed is the dueDate field on the due-date change
	// (#2013): empty, not a real day, or not YYYY-MM-DD. The Engagement
	// page composes the date from three boxes and checks it first, so this
	// is for a caller that sent its own body.
	MsgDueDateMalformed = "Enter the due date as a real date, like 2027-04-23"
	// MsgEndedOnNeeded answers a birth outcome of 'live_birth' or 'loss'
	// sent with no date: those two say the pregnancy ended, and when it
	// ended is the other half of that fact.
	MsgEndedOnNeeded = "Enter the date the pregnancy ended"
	// MsgEndedOnMalformed answers a date that will not parse.
	MsgEndedOnMalformed = "Enter the date the pregnancy ended as a real date, like 2027-04-23"
	// MsgEndedOnUnwanted answers a date sent with no outcome at all --
	// the one refusal here whose fix is to remove something rather than
	// supply it.
	MsgEndedOnUnwanted = "Remove the date, or say what happened to the pregnancy"
	// MsgBabiesOutOfRange is the babies field on the birth outcome form
	// (#4255), matching its own check.
	MsgBabiesOutOfRange = "Enter how many babies there were, from 1 to 9"
	// MsgBabiesUnwanted answers a count sent with an outcome nobody learned.
	MsgBabiesUnwanted = "Remove how many babies there were, or say what happened to the pregnancy"
	// MsgBornAliveNeeded is the babiesBornAlive field on a live birth of more
	// than one baby.
	MsgBornAliveNeeded = "Enter how many babies were born alive"
	// MsgBornAliveOutOfRange answers one outside the number of babies.
	MsgBornAliveOutOfRange = "Enter how many babies were born alive, from 1 to the number of babies"
	// MsgBornAliveUnwanted answers that count with any other outcome.
	MsgBornAliveUnwanted = "Remove how many babies were born alive, or say that a baby was"
)
