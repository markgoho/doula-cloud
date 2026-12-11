// Package consultationrequest receives a Consultation Request: a person's
// request, sent through a Practice's request link, asking the Practice to
// get in touch (#3175, ADR-0070).
//
// It is the one unauthenticated write the product has, so every refusal is
// made here, in the BFF, and the page's own attributes are a courtesy. The
// handler holds no session of either population and never reads a cookie.
// The write goes through consultation_request_receive() (00187), the one
// function that resolves the slug, stores the request and queues a
// notification for each Owner and Admin.
//
// This package stops at receipt. Sending the notification and expiring a
// request that nobody answered are #3176's; reading and acting on a
// request is #3177's.
package consultationrequest

import (
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"doula-cloud/api/internal/website"
)

// The most each field may hold, in characters (runes), and the database's
// CHECK constraints refuse the same lengths (00187).
const (
	MaxNameRunes    = 100
	MaxEmailRunes   = 254
	MaxPhoneRunes   = 30
	MaxMessageRunes = 1000
)

// MaxBodyBytes is how much of a request body the handler reads. A request
// at the limits above is a few kilobytes, so anything past this is not a
// person.
const MaxBodyBytes = 16 << 10

// The field names a post carries, in JSON and in a form alike.
const (
	FieldName     = "name"
	FieldEmail    = "email"
	FieldPhone    = "phone"
	FieldMessage  = "message"
	FieldHoneypot = "website"
)

// The two content types a post may have. Anything else is refused.
const (
	ContentTypeJSON = "application/json"
	ContentTypeForm = "application/x-www-form-urlencoded"
)

// EndpointPattern is the route.
const EndpointPattern = "POST /api/public/practices/{slug}/consultation-requests"

// The rate limit endpoints, one per cap so that each keeps its own
// counter: two rules in one Wrap on the same dimension would share a
// bucket. Every one of them starts with BucketPrefix, which is what a
// sweep of this endpoint's buckets matches (#3176).
const (
	BucketPrefix       = "consultation_request_"
	BucketIPHour       = BucketPrefix + "ip_hour"
	BucketIPDay        = BucketPrefix + "ip_day"
	BucketPracticeHour = BucketPrefix + "practice_hour"
)

// What consultation_request_receive() answers (00187).
const (
	outcomeStored    = "stored"
	outcomeDuplicate = "duplicate"
	outcomeClosed    = "closed"
)

// The static pages a post without JavaScript is sent to, at the site root:
// an unknown slug has no /p/<slug>/ of its own to hold one.
const (
	PathNotSent  = "/request/not-sent"
	PathTryLater = "/request/try-later"
	PathClosed   = "/request/closed"
)

// SentURL is where a person whose request was received is sent.
func SentURL(slug string) string {
	return website.SiteBaseURL + "/p/" + url.PathEscape(slug) + "/request/sent"
}

// The words a person reads beside a field or in the summary. They are
// screen copy, in the Voice of docs/design/brief.md.
const (
	msgProblem        = "There is a problem with your request"
	msgNameNeeded     = "Enter your name"
	msgNameLong       = "Your name must be 100 characters or fewer"
	msgNameOdd        = "Enter your name using letters, numbers and punctuation"
	msgEmailNeeded    = "Enter your email address"
	msgEmailLong      = "Your email address must be 254 characters or fewer"
	msgEmailFormat    = "Enter an email address in the right format, like name@example.com"
	msgPhoneLong      = "Your phone number must be 30 characters or fewer"
	msgPhoneOdd       = "Enter your phone number using numbers and punctuation"
	msgMessageLong    = "Your message must be 1,000 characters or fewer"
	msgMessageOdd     = "Your message has a character that can't be sent"
	msgClosed         = "This request link is not taking requests"
	msgBadContentType = "Send the request as JSON or as a form"
)

// fields is one post, read from either content type.
type fields struct {
	name, email, phone, message, honeypot string
}

// trapped reports whether the hidden field was filled: nobody who can see
// the page fills it.
func (f fields) trapped() bool {
	return strings.TrimSpace(f.honeypot) != ""
}

// slugShape is what a slug can look like (website.Slugify). A path value
// outside it names no Practice, and is not worth a query.
var slugShape = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

func slugPossible(slug string) bool {
	return len(slug) <= website.MaxSlugLength && slugShape.MatchString(slug)
}

// clean is the fields as they are stored: surrounding space trimmed, and a
// message's line breaks made "\n" whatever the browser sent, so the length
// a person sees counted is the one counted here.
func (f fields) clean() fields {
	f.name = strings.TrimSpace(f.name)
	f.email = strings.TrimSpace(f.email)
	f.phone = strings.TrimSpace(f.phone)
	f.message = strings.TrimSpace(strings.ReplaceAll(strings.ReplaceAll(f.message, "\r\n", "\n"), "\r", "\n"))
	return f
}

// check returns a message for each field that cannot be stored, keyed by
// the field's JSON name, or nil. f must already be clean.
func (f fields) check() map[string]string {
	problems := map[string]string{}

	switch n := utf8.RuneCountInString(f.name); {
	case f.name == "":
		problems[FieldName] = msgNameNeeded
	case n > MaxNameRunes:
		problems[FieldName] = msgNameLong
	case !plainText(f.name, false):
		problems[FieldName] = msgNameOdd
	}

	switch n := utf8.RuneCountInString(f.email); {
	case f.email == "":
		problems[FieldEmail] = msgEmailNeeded
	case n > MaxEmailRunes:
		problems[FieldEmail] = msgEmailLong
	case !emailShape(f.email):
		problems[FieldEmail] = msgEmailFormat
	}

	switch n := utf8.RuneCountInString(f.phone); {
	case n > MaxPhoneRunes:
		problems[FieldPhone] = msgPhoneLong
	case !plainText(f.phone, false):
		problems[FieldPhone] = msgPhoneOdd
	}

	switch n := utf8.RuneCountInString(f.message); {
	case n > MaxMessageRunes:
		problems[FieldMessage] = msgMessageLong
	case !plainText(f.message, true):
		problems[FieldMessage] = msgMessageOdd
	}

	if len(problems) == 0 {
		return nil
	}
	return problems
}

// plainText reports whether s is well-formed UTF-8 with no control
// character. A message may hold a line break and a tab, which are the two
// a textarea types; nothing else may hold either.
func plainText(s string, multiline bool) bool {
	if !utf8.ValidString(s) {
		return false
	}
	for _, r := range s {
		if r == '\n' || r == '\t' {
			if multiline {
				continue
			}
			return false
		}
		if unicode.IsControl(r) || r == ' ' || r == ' ' {
			return false
		}
	}
	return true
}

// emailShape reports whether s is one bare address, name@domain, with a
// dot in the domain. It is a shape check and not a proof the mailbox
// exists: the address is the Practice's to try, and no mail goes to it from
// here.
func emailShape(s string) bool {
	if !plainText(s, false) || strings.ContainsAny(s, " <>,;\"") {
		return false
	}
	addr, err := mail.ParseAddress(s)
	if err != nil || addr.Address != s {
		return false
	}
	domain := s[strings.LastIndex(s, "@")+1:]
	return strings.Contains(domain, ".") && !strings.HasPrefix(domain, ".") && !strings.HasSuffix(domain, ".")
}
