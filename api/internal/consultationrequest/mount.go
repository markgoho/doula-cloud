package consultationrequest

import (
	"database/sql"
	"net/http"
	"time"

	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/website"
)

// The caps ADR-0070 sets. Per address, 5 an hour and 20 a day. Per
// Practice, 30 an hour, which is the one that protects her inbox: many
// addresses can still spend it and block real requests to her for that
// hour, an accepted residual.
//
// One Wrap for each cap, under its own endpoint name: two IPRules in one
// Wrap would count into the same bucket. The address caps come first, so
// an address already over its own cap cannot spend the Practice's.
var (
	ipHourRules       = []ratelimit.Rule{ratelimit.IPRule(5, time.Hour)}
	ipDayRules        = []ratelimit.Rule{ratelimit.IPRule(20, 24*time.Hour)}
	practiceHourRules = []ratelimit.Rule{ratelimit.PathValueRule("slug", 30, time.Hour)}
)

const idempotencyReason = "a repeat of the same request within 24 hours is answered with the same success and stores nothing: the digest of the Practice, the lowercased email and the message is the key, so no Idempotency-Key header is read"

// Mount registers the public endpoint (#3175). It sits outside both
// sessions: the person has none, and the handler reads no cookie.
func Mount(ir *idempotency.Router, db *sql.DB) {
	chain := Handler(db)
	chain = ratelimit.Wrap(db, BucketPracticeHour, practiceHourRules)(chain)
	chain = ratelimit.Wrap(db, BucketIPDay, ipDayRules)(chain)
	chain = ratelimit.Wrap(db, BucketIPHour, ipHourRules)(chain)
	ir.PublicExempt(EndpointPattern, idempotencyReason, formRefusalsToPages(chain))
}

// formRefusalsToPages turns the 429 that ratelimit.Wrap writes into the
// 303 to PathTryLater a form post gets, so a person without JavaScript is
// not left on a page of JSON. A JSON post is not touched.
func formRefusalsToPages(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if isForm, _ := contentKind(r); isForm {
			w = &tryLaterWriter{ResponseWriter: w}
		}
		next.ServeHTTP(w, r)
	})
}

// tryLaterWriter answers 303 to PathTryLater in place of a 429 and drops
// the body that goes with it.
type tryLaterWriter struct {
	http.ResponseWriter
	redirected bool
}

func (t *tryLaterWriter) WriteHeader(status int) {
	if status == http.StatusTooManyRequests {
		t.redirected = true
		t.Header().Del("Content-Type")
		t.Header().Set("Location", website.SiteBaseURL+PathTryLater)
		status = http.StatusSeeOther
	}
	t.ResponseWriter.WriteHeader(status)
}

func (t *tryLaterWriter) Write(p []byte) (int, error) {
	if t.redirected {
		return len(p), nil
	}
	return t.ResponseWriter.Write(p) //nolint:wrapcheck // a pass-through of the writer's own answer
}
