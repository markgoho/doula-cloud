package question

import (
	"database/sql"
	"time"

	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/ratelimit"
)

type limit struct {
	bucket string
	rules  []ratelimit.Rule
}

// limits is each cap and the name its counters are kept under, which the sweep
// finds them by. An address's own come first, so one that is over its limit
// can't use up the site's.
var limits = []limit{
	{"qa_question_hour", []ratelimit.Rule{ratelimit.IPRule(10, time.Hour).WithReason(ReasonHour)}},
	{"qa_question_day", []ratelimit.Rule{ratelimit.IPRule(30, 24*time.Hour).WithReason(ReasonDay)}},
	{"qa_question_site", []ratelimit.Rule{ratelimit.SiteRule(300, 24*time.Hour).WithReason(ReasonSite)}},
}

// savedLimits are for a press with a saved answer. It costs nothing, so it
// takes none of the questions above, and these only stop a flood of records.
var savedLimits = []limit{
	{"qa_question_saved", []ratelimit.Rule{ratelimit.IPRule(100, time.Hour).WithReason(ReasonHour)}},
	{"qa_question_saved_site", []ratelimit.Rule{ratelimit.SiteRule(5000, 24*time.Hour).WithReason(ReasonSite)}},
}

// Mount registers the endpoint. It sits outside both sessions and reads no
// cookie: the person asking has no account.
func Mount(ir *idempotency.Router, db *sql.DB, sources *Sources, model Model) {
	ir.PublicExempt(EndpointPattern, "asking the same thing twice is two questions, and each is answered", Handler(db, sources, model))
}
