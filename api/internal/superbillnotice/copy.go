package superbillnotice

// The mail is content-free (ADR-0009, ADR-0011, ADR-0012): no Client name, no
// Practice name, no Engagement detail, and it does not say what is new, so it
// names nothing about a Superbill or insurance. It speaks to her in her own
// register (ADR-0005), with "you". The link is the only variable.
const subject = "There is something new in your portal"

func body(link string) string {
	return "Hello,\n\n" +
		"There is something new for you in your portal.\n\n" +
		link + "\n\n" +
		"If you weren't expecting this, you can safely ignore this email.\n"
}
