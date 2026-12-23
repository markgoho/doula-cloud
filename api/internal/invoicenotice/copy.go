package invoicenotice

// The mail is content-free (ADR-0009, ADR-0011, ADR-0012): no Client name, no
// amount, no Practice name, and no Engagement detail. It speaks to her in her
// own register (ADR-0005), with "you". The link is the only variable.
const (
	subjectRaised          = "You have a new invoice"
	subjectSeveralRaised   = "You have new invoices"
	subjectPaymentReceived = "Your payment was received"
)

func message(kind Kind, isSeveral bool, link string) (subject, text string) {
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
