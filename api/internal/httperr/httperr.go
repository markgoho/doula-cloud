// Package httperr keeps the address of an outbound request out of the error
// text it fails with.
package httperr

import (
	"errors"
	"net/url"
)

// WithoutURL is err without the request URL net/http puts in its text. A URL
// can name a person (Mailgun's bounce list is addressed by email address) or
// be a credential (a push endpoint), and an error's text ends in a log
// (docs/compliance/log-review.md). errors.Is still finds the cause.
func WithoutURL(err error) error {
	if u, ok := errors.AsType[*url.Error](err); ok {
		return u.Err
	}
	return err
}
