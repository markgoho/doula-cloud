package consultationrequest

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"net/url"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/website"
)

// Response is what a person gets back for a request that was received. It
// is the same for a request that was stored, one that repeats a request
// from the last 24 hours, and one that filled the hidden field, so nothing
// in the answer tells a sender which of the three she was.
type Response struct {
	Received bool `json:"received"`
}

// jsonBody is the shape of a JSON post: the four fields, and the hidden
// one.
type jsonBody struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Phone    string `json:"phone"`
	Message  string `json:"message"`
	Honeypot string `json:"website"`
}

// Handler is POST /api/public/practices/{slug}/consultation-requests.
//
// Two content types, and two kinds of answer. A JSON post gets a status
// code and the apierr shape: 200 received, 404 for an unknown slug, a link
// that is off or a Practice in its deletion window, 422 with details keyed
// by field, 429 over a limit, 403 from a wrong origin. A URL-encoded post
// is a browser submitting a form with JavaScript off, and has no screen to
// read a status from, so it is answered with a 303 to a static page:
// received to /p/<slug>/request/sent, 404 to PathClosed, 422 (and a body
// too large) to PathNotSent, and 429 and a failure of ours to PathTryLater.
// Any other content type is refused with 415.
//
// Nothing a person typed is written to a log line, and no cookie is read.
func Handler(db *sql.DB) apierr.Endpoint[Response] {
	return apierr.Bind[Response](http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")

		isForm, ok := contentKind(r)
		if !ok {
			apierr.Write(w, http.StatusUnsupportedMediaType, apierr.CodeInvalidArgument, msgBadContentType, nil)
			return
		}
		a := answerer{w: w, r: r, form: isForm}

		slug := r.PathValue("slug")
		if !slugPossible(slug) {
			a.closed()
			return
		}

		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBodyBytes))
		if err != nil {
			a.unreadable(err)
			return
		}
		f, ok := parse(isForm, body)
		if !ok {
			a.badBody()
			return
		}

		if f.trapped() {
			a.received(slug)
			return
		}

		f = f.clean()
		if problems := f.check(); problems != nil {
			a.problems(problems)
			return
		}

		outcome, err := receive(r.Context(), db, slug, f)
		if err != nil {
			log.Printf("consultationrequest: not stored (%s)", sqlState(err))
			a.failed()
			return
		}
		if outcome == outcomeClosed {
			a.closed()
			return
		}
		a.received(slug)
	}))
}

// contentKind reports whether the post is a form, and whether it is one
// of the two content types at all.
func contentKind(r *http.Request) (isForm, ok bool) {
	mediaType, params, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil {
		return false, false
	}
	if charset, given := params["charset"]; given && !strings.EqualFold(charset, "utf-8") {
		return false, false
	}
	switch mediaType {
	case ContentTypeJSON:
		return false, true
	case ContentTypeForm:
		return true, true
	}
	return false, false
}

// parse reads the post's fields. false is a body that is not what its
// content type says it is.
func parse(isForm bool, body []byte) (fields, bool) {
	if isForm {
		values, err := url.ParseQuery(string(body))
		if err != nil {
			return fields{}, false
		}
		return fields{
			name:     values.Get(FieldName),
			email:    values.Get(FieldEmail),
			phone:    values.Get(FieldPhone),
			message:  values.Get(FieldMessage),
			honeypot: values.Get(FieldHoneypot),
		}, true
	}
	var in jsonBody
	if err := json.Unmarshal(body, &in); err != nil {
		return fields{}, false
	}
	return fields{name: in.Name, email: in.Email, phone: in.Phone, message: in.Message, honeypot: in.Honeypot}, true
}

// receive stores the request through consultation_request_receive() and
// says what became of it. Empty optional fields are stored as no value.
func receive(ctx context.Context, db *sql.DB, slug string, f fields) (string, error) {
	var outcome string
	err := db.QueryRowContext(ctx,
		`SELECT consultation_request_receive($1, $2, $3, $4, $5, $6)`,
		slug, f.name, f.email, nullIfEmpty(f.phone), nullIfEmpty(f.message), clock.Now(ctx),
	).Scan(&outcome)
	return outcome, err //nolint:wrapcheck // the one caller logs its SQLSTATE and nothing else, so a wrap would add no fact
}

func nullIfEmpty(s string) sql.NullString {
	return sql.NullString{String: s, Valid: s != ""}
}

// sqlState is the SQLSTATE of err, or "other". Never the error's text: a
// constraint violation's detail quotes the row, and a row here is what a
// person typed.
func sqlState(err error) string {
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok {
		return pgErr.Code
	}
	return "other"
}

// answerer writes the answer to one request in the form its content type
// calls for.
type answerer struct {
	w    http.ResponseWriter
	r    *http.Request
	form bool
}

func (a answerer) redirect(location string) {
	http.Redirect(a.w, a.r, location, http.StatusSeeOther) //nolint:gosec // G710: location is the site's base URL and a fixed path, or a slug that slugPossible passed, path-escaped
}

func (a answerer) received(slug string) {
	if a.form {
		a.redirect(SentURL(slug))
		return
	}
	apierr.WriteJSON(a.w, http.StatusOK, Response{Received: true})
}

func (a answerer) closed() {
	if a.form {
		a.redirect(website.SiteBaseURL + PathClosed)
		return
	}
	apierr.Write(a.w, http.StatusNotFound, apierr.CodeNotFound, msgClosed, nil)
}

func (a answerer) problems(details map[string]string) {
	if a.form {
		a.redirect(website.SiteBaseURL + PathNotSent)
		return
	}
	apierr.Write(a.w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, msgProblem, details)
}

func (a answerer) badBody() {
	if a.form {
		a.redirect(website.SiteBaseURL + PathNotSent)
		return
	}
	apierr.WriteError(a.w, "Invalid request body", http.StatusBadRequest)
}

func (a answerer) unreadable(err error) {
	if _, tooLarge := errors.AsType[*http.MaxBytesError](err); tooLarge {
		if a.form {
			a.redirect(website.SiteBaseURL + PathNotSent)
			return
		}
		apierr.Write(a.w, http.StatusRequestEntityTooLarge, apierr.CodePayloadTooLarge, "Your request is too large to send", nil)
		return
	}
	// coverage:ignore reason: a body that fails mid-read is a dropped connection, which a test server cannot stage
	a.badBody()
}

func (a answerer) failed() {
	if a.form {
		a.redirect(website.SiteBaseURL + PathTryLater)
		return
	}
	apierr.WriteError(a.w, apierr.MsgInternalError, http.StatusInternalServerError)
}
