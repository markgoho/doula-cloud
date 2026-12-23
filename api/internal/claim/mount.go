package claim

import (
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

const engagementBase = "/api/practices/{practiceId}/engagements/{engagementId}/claims"

// Mount registers the Claim endpoints. Who acts is decided in each handler:
// an Owner, an Admin, or a Doula for the Visits she rendered. The writes are
// mounted attaching, so a contractor Doula reaches only an Engagement she
// holds a granted Attachment for (ADR-0008).
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, opts ...Option) {
	var o mountOptions
	for _, opt := range opts {
		opt(&o)
	}
	g.Get(engagementBase, staffauth.AnyStaff, ListHandler())
	g.Get(engagementBase+"/visits", staffauth.AnyStaff, VisitsHandler())
	g.Get(engagementBase+"/{claimId}", staffauth.AnyStaff, GetHandler())
	ir.Replayable("POST "+engagementBase, true, PostHandler())
	ir.Exempt("PUT "+engagementBase+"/{claimId}/lines/{lineId}/practitioner-attestation",
		"naturally idempotent (docs/api-design.md rule 4): attesting a line already attested writes nothing and answers the same 200",
		true, AttestHandler())
	ir.Exempt("PUT "+engagementBase+"/{claimId}/lines/{lineId}/in-person-exception",
		"naturally idempotent (docs/api-design.md rule 4): stating the exception a line already carries writes nothing and answers the same 200",
		true, StateExceptionHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/send", true, SendHandler(o.eligibility))
	ir.Replayable("POST "+engagementBase+"/{claimId}/mailed", true, RecordMailingHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/mailed-again", true, RecordNextMailingHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/mailings/{mailingId}/correct", true, CorrectMailingHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/correct", true, CorrectHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/void", true, VoidHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/payer-answer", true, RecordPayerAnswerHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/paper-answer", true, RecordPaperAnswerHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/review-request", true, RecordReviewRequestHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/review-answer", true, RecordReviewAnswerHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/next-payer", true, NextPayerHandler())
	ir.Replayable("POST "+engagementBase+"/{claimId}/remove-visits", true, RemoveVisitsHandler())
	ir.Exempt("PUT "+engagementBase+"/{claimId}/lines/{lineId}",
		"naturally idempotent (docs/api-design.md rule 4): setting a field of a correction's line to the value it holds changes nothing and answers the same 200",
		true, EditLineHandler())
	ir.Exempt("PUT "+engagementBase+"/{claimId}/lines/{lineId}/from-visit",
		"naturally idempotent (docs/api-design.md rule 4): filling a line that already agrees with its Visit changes nothing and answers the same 200",
		true, RefillLineHandler())
	ir.Exempt("DELETE "+engagementBase+"/{claimId}",
		"deleting a draft that is already gone refuses with a 404 and changes nothing",
		true, DeleteHandler())
	if o.client != nil {
		RegisterResponses(o.events, o.client)
		ir.Exempt("POST "+engagementBase+"/{claimId}/check-status",
			"a question to the payer: asking again asks again and records another check with who asked, which is what pressing it twice means",
			true, CheckStatusHandler(o.client))
		ir.Replayable("POST "+engagementBase+"/{claimId}/refile", true, RefileHandler())
	}
}

// Option configures Mount.
type Option func(*mountOptions)

type mountOptions struct {
	eligibility *engagement.Eligibility
	client      clearinghouse.Client
	events      *clearinghouse.Registry
}

// WithClearinghouse gives the Claim what comes back from the payer: the
// handlers for its acknowledgments and remittances, and "Check status".
func WithClearinghouse(client clearinghouse.Client, events *clearinghouse.Registry) Option {
	return func(o *mountOptions) { o.client, o.events = client, events }
}

// WithEligibility gives the send the checker it runs for each date of service.
func WithEligibility(e *engagement.Eligibility) Option {
	return func(o *mountOptions) { o.eligibility = e }
}
