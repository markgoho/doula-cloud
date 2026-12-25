package main

import (
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/question"
)

// What a person with no account calls: a Practice's request link (ADR-0070),
// and the Q&A on the marketing site (ADR-0085).
//
// Outside both sessions -- there is no Staff member and no Client -- so
// none of it reads a cookie, and csrf.WrapWithPublic holds its own origin
// list for the /api/public/ prefix. Every route here goes through ir's
// PublicExempt, which refuses to register without a reason, so
// idempotency_guardrail_test.go can hold the prefix to it.
func registerPublicRoutes(ir *idempotency.Router, d Deps) {
	consultationrequest.Mount(ir, d.DB)
	question.Mount(ir, d.DB, d.QuestionSources, d.QuestionModel)
}
