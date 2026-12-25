// Package ratelimit is docs/api-design.md section 6's defensive rate
// limiting, applied as a decorator a handler wraps in -- the same shape
// idempotency.Wrap and staffauth/clientauth.Middleware already use.
//
// Counters live in Postgres (rate_limit_buckets, 00060) rather than in
// process memory: Cloud Run scales the BFF to more than one instance, so
// an in-process counter would not actually limit anything (ADR-0004
// already made this call for sessions and idempotency keys). Wrap runs
// on its own short query against db, not the caller's own transaction --
// every endpoint this package fronts (staff signup, login, staff/portal
// invitation acceptance, the pre-account Offer routes) opens its own
// transaction after Wrap has already decided whether to let the request
// through, so there is no shared transaction to join.
package ratelimit

import (
	"cmp"
	"context"
	"database/sql"
	"fmt"
	"log"
	"math"
	"net/http"
	"strconv"
	"sync/atomic"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/pgerr"
)

// addressDimension is IPRule's Dimension, the one SetAddressScale scales.
const addressDimension = "ip"

// addressScale is what Wrap multiplies every IPRule's Max by. Read on
// every request and set once at startup, so it is atomic rather than a
// plain int a racing read could tear.
var addressScale atomic.Int64

func init() { addressScale.Store(1) }

// SetAddressScale multiplies the cap of every IPRule by scale, and no
// other dimension's. main sets it from stackswitch.AddressScale, which is
// 1 everywhere but the end-to-end stack: there every request the suite
// makes arrives from one loopback address, so one pass of the suite
// spends a per-address cap sized for one caller many times over (#1858).
// The scaled cap still counts and still refuses.
func SetAddressScale(scale int) { addressScale.Store(int64(scale)) }

// limit is rule's cap after the address scale.
func limit(rule Rule) int {
	if rule.Dimension == addressDimension {
		return rule.Max * int(addressScale.Load())
	}
	return rule.Max
}

// Rule is one dimension a request is checked and counted against,
// independently of every other Rule passed to Wrap alongside it. An
// endpoint combines more than one so that evading any single dimension --
// rotating IP addresses, or replaying a stolen credential from a fresh
// address -- still runs into another (docs/api-design.md ties this to
// "at least the subject and the client IP").
type Rule struct {
	// Dimension names this Rule in the bucket key and in a refusal's
	// logged row -- "ip", "token", "offerId", etc.
	Dimension string
	// Key extracts this Rule's value for the current request. ok is
	// false when the dimension does not apply to this request (no
	// Bearer token present, say), in which case this Rule is skipped
	// entirely rather than counted against an empty key.
	Key func(r *http.Request) (key string, ok bool)
	// Max is how many requests within Window this key may make before
	// Wrap refuses the next one.
	Max int
	// Window is the rolling period Max applies over.
	Window time.Duration
	// Reason is what a refusal's body calls this limit, for the caller's
	// code to read. Empty means Dimension. Set it with WithReason.
	Reason string
}

// WithReason is rule under a name of its own in a refusal, for an endpoint
// whose caller has to tell two limits on one dimension apart, such as an
// hour's and a day's.
func (rule Rule) WithReason(reason string) Rule {
	rule.Reason = reason
	return rule
}

// reason is the name a refusal gives rule.
func (rule Rule) reason() string { return cmp.Or(rule.Reason, rule.Dimension) }

// Wrap enforces every rule in rules against db, keyed per rule by
// endpoint plus the rule's own Dimension and extracted key. A request
// that exceeds any single rule is refused with 429, a Retry-After header,
// and docs/api-design.md section 7's structured error body; the refusal
// is also recorded in rate_limit_refusals (00060) so repeated refusals
// against one address can be seen after the fact. Rules are checked in
// order and short-circuit on the first breach -- a rule after the
// breaching one is not touched for this request, which only means it
// under-counts a request that was refused anyway on another dimension.
func Wrap(db *sql.DB, endpoint string, rules []Rule) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if Enforce(w, r, db, endpoint, rules) {
				next.ServeHTTP(w, r)
			}
		})
	}
}

// Conn is what the counters are read and written through: a *sql.DB for a
// route that sits outside any transaction, or the request's own *sql.Tx
// for a handler already inside staffauth.Middleware, which holds the
// request's one pool connection and would hang the pool by asking for a
// second (#2432).
type Conn interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// refusal is what the person who hit the limit reads. The exact seconds are in
// Retry-After; the sentence rounds them up to a wait a person would say.
func refusal(retryAfter int) string {
	n, unit := (retryAfter+59)/60, "minute"
	if n >= 120 {
		n, unit = (n+59)/60, "hour"
	}
	if n != 1 {
		unit += "s"
	}
	return fmt.Sprintf("Too many tries in a short time. Try again in %d %s.", n, unit)
}

// Enforce is Wrap's check on conn, for a handler that already holds the
// request's transaction (#2871): it counts the request against every rule
// and reports whether the handler may go on. When it reports false it has
// already written the 429 or the 500, and the handler returns.
func Enforce(w http.ResponseWriter, r *http.Request, conn Conn, endpoint string, rules []Rule) bool {
	// tightestLimit/tightestRemaining track the rule closest to its
	// own cap, across every rule this request is checked against --
	// docs/api-design.md section 6's RateLimit-Limit/-Remaining
	// headers report that one, the same way a multi-dimension limit
	// is only as generous as its tightest dimension.
	tightestLimit, tightestRemaining := 0, -1
	// One instant for the whole request (#1992): every bucket's
	// window is judged and restarted at it, and Retry-After is
	// counted from it.
	now := clock.Now(r.Context())

	for _, rule := range rules {
		key, ok := rule.Key(r)
		if !ok {
			continue
		}

		count, windowStart, err := touch(r.Context(), conn, bucketKey(endpoint, rule.Dimension, key), rule.Window, now)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return false
		}

		maxRequests := limit(rule)
		if count > maxRequests {
			retryAfter := retryAfterSeconds(windowStart, now, rule.Window)
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			if err := recordRefusal(r.Context(), conn, endpoint, rule.Dimension, key); err != nil {
				// A failed refusal log must not itself turn a refusal
				// into a 500 -- the caller already isn't getting
				// through, and the log is for investigation, not
				// enforcement. Logged, not surfaced.
				log.Printf("ratelimit: record refusal: %v", pgerr.Loggable(err))
			}
			w.Header().Set("Retry-After", strconv.Itoa(retryAfter))
			w.Header().Set("RateLimit-Limit", strconv.Itoa(maxRequests))
			w.Header().Set("RateLimit-Remaining", "0")
			apierr.WriteRateLimited(w, refusal(retryAfter), rule.reason())
			return false
		}

		remaining := maxRequests - count
		if tightestRemaining < 0 || remaining < tightestRemaining {
			tightestLimit, tightestRemaining = maxRequests, remaining
		}
	}

	if tightestRemaining >= 0 {
		w.Header().Set("RateLimit-Limit", strconv.Itoa(tightestLimit))
		w.Header().Set("RateLimit-Remaining", strconv.Itoa(tightestRemaining))
	}
	return true
}

// bucketKey namespaces a rate_limit_buckets row by the endpoint and rule
// it belongs to, so the same email or IP is counted separately per
// endpoint -- hammering signup does not spend login's budget. Two rules on
// one dimension would share a row, so an hour's limit and a day's limit on
// the same address are two Wraps with two endpoint names.
func bucketKey(endpoint, dimension, key string) string {
	return endpoint + ":" + dimension + ":" + key
}

// touch atomically increments the bucket named key for the current
// window, starting a fresh window (count reset to 1) if the stored one
// has rolled off. The whole read-modify-write happens in one statement so
// two requests racing on the same key -- across Cloud Run instances, not
// just goroutines -- still serialize on the row rather than both reading
// a stale count.
//
// No reaper deletes an old bucket: a key nobody re-touches is a few idle
// bytes, and the CASE above resets it in place the moment anyone does,
// the same trade idempotency.go's TTL comment documents for
// idempotency_keys.
//
// The window is judged and restarted at now, Wrap's clock.Now(ctx)
// (#1992), not SQL now(): window_start is then written and read on the
// one clock retryAfterSeconds counts from, so a fixed-clock test reaches
// the window's edge and a moved clock moves the window with it.
func touch(ctx context.Context, db Conn, key string, window time.Duration, now time.Time) (count int, windowStart time.Time, err error) {
	err = db.QueryRowContext(ctx,
		`INSERT INTO rate_limit_buckets (key, window_start, count)
		 VALUES ($1, $2, 1)
		 ON CONFLICT (key) DO UPDATE SET
		     count = CASE WHEN rate_limit_buckets.window_start <= $3
		                  THEN 1 ELSE rate_limit_buckets.count + 1 END,
		     window_start = CASE WHEN rate_limit_buckets.window_start <= $3
		                  THEN $2 ELSE rate_limit_buckets.window_start END
		 RETURNING count, window_start`,
		key, now, now.Add(-window),
	).Scan(&count, &windowStart)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, time.Time{}, fmt.Errorf("ratelimit: touch bucket: %w", err)
	}
	return count, windowStart, nil
}

// recordRefusal appends one rate_limit_refusals row (00060) for a request
// this rule just turned away.
func recordRefusal(ctx context.Context, db Conn, endpoint, dimension, key string) error {
	if _, err := db.ExecContext(ctx,
		`INSERT INTO rate_limit_refusals (endpoint, dimension, key_value) VALUES ($1, $2, $3)`,
		endpoint, dimension, key,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("ratelimit: record refusal: %w", err)
	}
	return nil
}

// retryAfterSeconds is how long the caller must wait for windowStart's
// bucket to roll off, rounded up so a caller retrying at exactly this
// value never arrives a moment too early. now is #773's Clock seam,
// read once by Wrap and passed in here rather than called again: touch
// wrote windowStart from that same instant or kept one later than
// now - window (#1992), so the two are on one clock.
func retryAfterSeconds(windowStart, now time.Time, window time.Duration) int {
	remaining := int(math.Ceil(windowStart.Add(window).Sub(now).Seconds()))
	if remaining < 1 {
		// coverage:ignore reason: a floor only: touch keeps a window_start later than now - window, so remaining is always positive and this is never reached
		return 1
	}
	return remaining
}
