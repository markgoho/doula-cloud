# A Practice's request page and its outcome pages

The copy of `doula.cloud/p/<slug>/request`, `/p/<slug>/request/sent` and the three outcome pages at `/request/closed`, `/request/not-sent` and `/request/try-later` ([#3178](https://github.com/markgoho/doula-cloud/issues/3178)). The sentences of the form, the privacy lines and the sent page are fixed by [ADR-0070](../adr/0070-a-practices-request-link-is-built-as-an-exception-to-the-feature-rule.md), "The form" and "Privacy". The three outcome pages are written here.

The reader is a family, not a doula. A Practice's name is `{Practice name}`. The words say "client" in lowercase, use no third-person pronoun for anyone, and say "you" and "your" to the reader (the Voice section of [`docs/design/brief.md`](../design/brief.md)). Pass two of [the copy review](../agents/copy-review.md), the founder's read-aloud, is tracked in [#3159](https://github.com/markgoho/doula-cloud/issues/3159).

## `/p/<slug>/request`

- Heading: Request a consultation with {Practice name}
- Labels: Your name; Email address; Phone number (optional); Message (optional)
- Hint under Message (optional): You could say what support you're looking for and when your baby is due or was born. Don't include medical details.
- Honeypot label: Leave this empty
- Above the button: Your request goes to {Practice name}. DoulaCloud is the software the practice uses and stores the request for the practice. DoulaCloud doesn't sell it or use it to advertise to you. The Privacy Policy says more.
- Button: Send request
- Error summary heading: There is a problem
- Field messages come from the BFF (`api/internal/consultationrequest`): "Enter your name", "Enter an email address in the right format, like name@example.com", "Your message must be 1,000 characters or fewer".
- Credit: Published with DoulaCloud.
- Meta description: Send {Practice name} your name and an email address, and a message if you like.

## `/p/<slug>/request/sent`

- Heading: Request sent
- {Practice name} has your request.
- A person at the practice will reply by email, or by phone if you gave a number.
- DoulaCloud hasn't sent you an email.
- If {Practice name} doesn't add you as a client, your request is deleted 90 days from today.

No response time is promised, because the product cannot keep that promise for the Practice.

## `/request/closed`

- Heading: This page isn't taking requests
- Your request wasn't sent, and nothing you typed was kept.
- To reach the practice, use the contact details on its own website.

## `/request/not-sent`

- Heading: Your request wasn't sent
- Go back to the page and check that you gave your name and an email address in the right format.
- Your message can be up to 1,000 characters. What you typed will still be there.

## `/request/try-later`

- Heading: Try again later
- Your request wasn't sent.
- Go back to the page and send it again in an hour. What you typed will still be there.
