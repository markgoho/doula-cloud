package staffnotice

import "time"

// offerReceivedSubject and offerReceivedText are the Offer mail to
// someone already at the Practice. ADR-0009's rule, as the email-path
// Offer mail keeps it (offer.offerSubject): no Practice, no Client, no
// fee. The subject and first line are that mail's own, so the two read
// alike; the date is when the Offer expires, in the Practice's zone with
// the zone named. Worded from three persona consults on #2267.
const offerReceivedSubject = "You've been offered work on DoulaCloud"

const expiresLayout = "January 2, 2006, 3:04pm MST"

func offerReceivedText(link string, expiresAt time.Time) string {
	return "Hello,\n\n" +
		"You've been offered work at a practice on DoulaCloud. This link opens the offer at that practice:\n\n" +
		link + "\n\n" +
		"Answer by " + expiresAt.Format(expiresLayout) + ". After that, the offer expires.\n\n" +
		"If you have questions, reply to this email.\n"
}

// offerClosedSubject and offerClosedText are the mail to a Doula when another
// is booked for work they were offered (#4289). ADR-0009 as offerReceivedText
// keeps it, and it does not name who was booked.
const offerClosedSubject = "Work you were offered on DoulaCloud has gone to someone else"

func offerClosedText(link string) string {
	return "Hello,\n\n" +
		"Work you were offered at your practice on DoulaCloud has gone to someone else. This link opens your offers at that practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// putOnEngagementSubject and putOnEngagementText are the mail to a Doula
// someone else added to an Engagement (#2403). ADR-0009 kept on
// 2026-11-01: no Client, colleague or Practice; the Engagement page,
// one sign-in away, names the Client and who put her on. "A client",
// not "a client's birth", because an Engagement may be postpartum care
// only. Shaped like offerReceivedText, from the persona consults on
// #2403.
const putOnEngagementSubject = "You've been added to a client on DoulaCloud"

func putOnEngagementText(link string) string {
	return "Hello,\n\n" +
		"You've been added to a client at your practice on DoulaCloud. This link opens that client's page at your practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// putOnCallSubject, onCallDaysSubject and their texts are the mail to a Doula
// someone else put on call or named as cover, or whose on-call days they
// changed (#4357). ADR-0009 as putOnEngagementText keeps it: no Client,
// colleague, Practice or date. The second says "changed", true of days taken
// away as of days added.
const (
	putOnCallSubject  = "You've been put on call on DoulaCloud"
	onCallDaysSubject = "Your on-call days changed on DoulaCloud"
)

func putOnCallText(link string) string {
	return "Hello,\n\n" +
		"You've been put on call for a client at your practice on DoulaCloud. This link opens that client's page at your practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

func onCallDaysText(link string) string {
	return "Hello,\n\n" +
		"Your on-call days for a client at your practice on DoulaCloud changed. This link opens that client's page at your practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// takenOffEngagementSubject and takenOffEngagementText are the mail to a
// Doula someone else removed from an Engagement (#2596). ADR-0009 as
// putOnEngagementText keeps it: no Client, colleague or Practice. A
// contractor who holds neither Owner nor Admin can no longer open the
// Engagement, only the screen that says her work ended, so her mail says
// that is where the link goes and repeats that screen's line about her
// fee, her terms and her pay (Lena, on #2596). An employee can still open
// the client's page. Both say her visits that have not happened yet stay hers until the
// Practice moves them, with no date or kind of visit (#2634).
const takenOffEngagementSubject = "You've been removed from a client on DoulaCloud"

const openVisitsStayLine = "Any visits with this client that haven't happened yet stay yours until your practice moves them to someone else."

func takenOffEngagementText(link string, isContractor bool) string {
	if isContractor {
		return "Hello,\n\n" +
			"You've been removed from a client at your practice on DoulaCloud. This link shows the day your work ended:\n\n" +
			link + "\n\n" +
			openVisitsStayLine + "\n\n" +
			"Your fee, the terms and what you were paid stay on your Offers page.\n\n" +
			"If you have questions, reply to this email.\n"
	}
	return "Hello,\n\n" +
		"You've been removed from a client at your practice on DoulaCloud. This link opens that client's page at your practice:\n\n" +
		link + "\n\n" +
		openVisitsStayLine + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// visitReassignedToSubject, visitReassignedFromSubject and their texts
// are the mail to a Doula someone else moved a Visit onto, or off (#2436).
// ADR-0009 as putOnEngagementText keeps it: no Client, colleague,
// Practice, date or kind of Visit; the Engagement page, one sign-in away,
// lists the Visit and who has it. "A visit", not "the client", for the
// one removed from her: she may still be on the Client. Worded from the
// persona consults on #2436.
const (
	visitReassignedToSubject   = "You've been added to a visit on DoulaCloud"
	visitReassignedFromSubject = "You've been removed from a visit on DoulaCloud"
)

func visitReassignedToText(link string) string {
	return "Hello,\n\n" +
		"You've been added to a visit at your practice on DoulaCloud. This link opens that client's page at your practice, where the visit is listed:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// cantDoAskedSubject, cantDoKeptOnSubject and their texts are the mail to the
// Owners and Admins when a Doula says "I can't do this one", and to the Doula
// kept on (#4358). ADR-0009 as the others keep it: no Client, Doula, Practice
// or reason.
const (
	cantDoAskedSubject  = "A doula can't stay with one of your clients on DoulaCloud"
	cantDoKeptOnSubject = "You're staying with a client on DoulaCloud"
)

func cantDoAskedText(link string) string {
	return "Hello,\n\n" +
		"A doula at your practice said \"I can't do this one\" about a client on DoulaCloud. The doula stays on until you answer. This link opens that client's page at your practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

func cantDoKeptOnText(link string) string {
	return "Hello,\n\n" +
		"You said \"I can't do this one\" about a client at your practice on DoulaCloud, and your practice has kept you on. This link opens that client's page at your practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// voidCopies is the mail about a Contract's void request (#2953), by kind,
// with the status the request must still have for it to be true.
// ADR-0009 and ADR-0028 as putOnEngagementText keeps them: no Client,
// colleague, Practice or reason. The Engagement page, one sign-in away,
// names the Client and the Doula and holds the decline's reason beside the
// request.
var voidCopies = map[Kind]struct{ status, subject, sentence string }{
	KindVoidRequested: {
		"open", "A void request is waiting on DoulaCloud",
		"A doula at your practice asked for a contract to be voided on DoulaCloud. This link opens that client's page at your practice, where the request is:",
	},
	KindVoidDeclined: {
		"declined", "A void request was declined on DoulaCloud",
		"Your request to void a contract at your practice on DoulaCloud was declined. This link opens that client's page at your practice, where the reason is:",
	},
	KindVoidGranted: {
		"voided", "A contract you asked to void was voided on DoulaCloud",
		"The contract you asked to void at your practice on DoulaCloud was voided. This link opens that client's page at your practice:",
	},
}

func voidText(sentence, link string) string {
	return "Hello,\n\n" +
		sentence + "\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// contractSignedSubject and contractSignedText are the mail to whoever sent a
// Contract its Client has now signed (#4047). ADR-0009 as the others keep it:
// no Client, fee or word of the Contract; the page, one sign-in away, holds
// them.
const contractSignedSubject = "A client signed a contract on DoulaCloud"

func contractSignedText(link string) string {
	return "Hello,\n\n" +
		"A client signed a contract from your practice on DoulaCloud. This link opens the contract:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// superbillIssuedSubject and superbillIssuedText are the mail to a Doula a
// Superbill names on a line (#3396), so an insurer's call is no surprise.
// ADR-0009 as putOnEngagementText keeps it: no Client, colleague or
// Practice; the Engagement page, one sign-in away, names the Client and
// holds the Superbill.
const superbillIssuedSubject = "A superbill naming you was issued on DoulaCloud"

func superbillIssuedText(link string) string {
	return "Hello,\n\n" +
		"A superbill that names you was issued at your practice on DoulaCloud. This link opens that client's page at your practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// enrollmentTaskAssignedSubject and enrollmentTaskAssignedText are the mail
// to the person an enrollment task lands on (#3470). ADR-0009 as the others
// keep it, and no Client, payer or form either: the task page, one sign-in
// away, holds the instructions.
const enrollmentTaskAssignedSubject = "Something needs you on DoulaCloud"

func enrollmentTaskAssignedText(link string) string {
	return "Hello,\n\n" +
		"A task is waiting for you at your practice on DoulaCloud. This link opens it:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// visitRequestedSubject and visitRequestedText are the mail to the Doulas on an
// Engagement, or the Owners and Admins where none is on it, when a Client asks
// for a Visit (#3685, ADR-0079). ADR-0009 as the others keep it: no Client,
// day, time or note; the page, one sign-in away, holds the request.
const visitRequestedSubject = "A client asked for a visit on DoulaCloud"

func visitRequestedText(link string) string {
	return "Hello,\n\n" +
		"A client at your practice asked for a visit on DoulaCloud. This link opens that client's page at your practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// familyPickedSubject, familyPickLostSubject and their texts are the mail to
// the Owners and Admins when a family picks a Doula, and when that Doula can no
// longer do it (#4367). ADR-0009 as the others keep it: no Client, Doula, day
// or reason; the Offers section, one sign-in away, names them.
const (
	familyPickedSubject   = "A client picked a doula on DoulaCloud"
	familyPickLostSubject = "The doula a client picked is not available on DoulaCloud"
)

func familyPickedText(link string) string {
	return "Hello,\n\n" +
		"A client at your practice picked a doula on DoulaCloud, and nobody is booked. This link opens that client's offers at your practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

func familyPickLostText(link string) string {
	return "Hello,\n\n" +
		"The doula a client at your practice picked on DoulaCloud is no longer available, and nobody is booked. This link opens that client's offers at your practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// billingDateDueSubject and billingDateDueText are the mail for a date the
// law sets coming due (#3471), at 60 and again at 14 days. One text for both:
// it names no date, doula, payer or program; the page, one sign-in away, does.
const billingDateDueSubject = "A date is coming due on DoulaCloud"

func billingDateDueText(link string) string {
	return "Hello,\n\n" +
		"A date for insurance billing is coming due at your practice on DoulaCloud. This link opens it:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

func visitReassignedFromText(link string, isEndedContractor bool) string {
	if isEndedContractor {
		return "Hello,\n\n" +
			"You've been removed from a visit at your practice on DoulaCloud. Someone else has it now. This link shows the day your work ended:\n\n" +
			link + "\n\n" +
			"Your fee, the terms and what you were paid stay on your Offers page.\n\n" +
			"If you have questions, reply to this email.\n"
	}
	return "Hello,\n\n" +
		"You've been removed from a visit at your practice on DoulaCloud. Someone else has it now. This link opens that client's page at your practice:\n\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}
