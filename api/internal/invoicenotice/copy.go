package invoicenotice

// The mail is content-free (ADR-0009, ADR-0011, ADR-0012): no Client name, no
// amount, no Practice name, and no Engagement detail. It speaks to her in her
// own register (ADR-0005), with "you". The link is the only variable.
const (
	subjectRaised          = "You have a new invoice"
	subjectSeveralRaised   = "You have new invoices"
	subjectPaymentReceived = "Your payment was received"
	subjectReminder        = "A reminder about your invoice"
	subjectSeveralReminder = "A reminder about your invoices"
)

func message(kind Kind, isSeveral bool, link string) (subject, text string) {
	if kind == Reminder && isSeveral {
		return subjectSeveralReminder, reminderBody("you have invoices to pay", link)
	}
	if kind == Reminder {
		return subjectReminder, reminderBody("you have an invoice to pay", link)
	}
	if kind == PaymentReceived {
		return subjectPaymentReceived, body("Your payment was received. Thank you.", link)
	}
	if isSeveral {
		return subjectSeveralRaised, body("You have new invoices waiting for you.", link)
	}
	return subjectRaised, body("You have a new invoice waiting for you.", link)
}

func body(line, link string) string {
	return "Hello,\n\n" +
		line + "\n\n" +
		link + "\n\n" +
		"If you weren't expecting this, you can safely ignore this email.\n"
}

// reminderBody reads the same before and after the due day: it never says the
// Invoice is late.
func reminderBody(what, link string) string {
	return "Hello,\n\n" +
		"This is a reminder that " + what + ".\n\n" +
		link + "\n\n" +
		"If you've already paid, you can ignore this email.\n"
}
