package contractnotice

// The mail is content-free (ADR-0009, ADR-0011, #221): no Client name, no
// Engagement detail and, for v1, no Practice name, in subject or body. It
// speaks to her in her own register (ADR-0005): "contract", lowercase, and
// "you". The link is the only variable.
const (
	sentSubject     = "You have a contract waiting for you"
	reminderSubject = "A reminder: you have a contract waiting for you"
	addedSubject    = "You have something to read and agree to"
	backSubject     = "Your contract isn't ready to sign yet"
)

func copyFor(kind Kind, link string) (subject, text string) {
	switch kind {
	case KindReminder:
		return reminderSubject, body("This is a reminder that you have a contract waiting for your signature.", link)
	case KindHoursAdded:
		return addedSubject, body("There is a change to your contract for you to read and agree to.", link)
	case KindTakenBack:
		return backSubject, body("The contract sent to you was taken back so it can be changed. You have nothing to sign for now. You'll get another email when it's ready.", link)
	case KindSent:
	}
	return sentSubject, body("You have a contract waiting for your signature.", link)
}

func body(sentence, link string) string {
	return "Hello,\n\n" +
		sentence + "\n\n" +
		link + "\n\n" +
		"If you weren't expecting this, you can safely ignore this email.\n"
}
