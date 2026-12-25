package contracts

import (
	"database/sql"

	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/staffauth"
)

// Mount registers the Contract Template, the Practice-wide Contracts list
// and "void requests awaiting" roll-up (#2749, #971), the per-Engagement Contract's scope-vs-money split (ADR-0008)
// and its lifecycle writes, the Signed PDF, and the Client portal's own
// contract read, sign, and PDF.
//
// Every Contract write below carries a role declaration at the mount
// (#970), registered through ir.ExemptGated or ir.ReplayableGated rather than the role-free
// ir.Exempt, which panics if the role list is ever left empty, the same
// guarantee a GET's role list already carries. Create, set values, send
// and #971's own void-request are staffauth.AnyStaff -- #282's write
// table gives them to whoever reaches the Engagement at all (Owner,
// Admin, an employed Doula, or a contractor on a granted attachment), so
// the mount adds no role restriction beyond the AttachingWrite reach
// test attaching=true already applies. Void, the void-request decline,
// and the Template's own write are narrower -- OwnerAndAdmin.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, db *sql.DB, store objectstore.ObjectStore, pusher push.Pusher, voidInvoices InvoiceVoider) {
	g.Get("/api/practices/{practiceId}/contract-template", staffauth.AnyStaff, GetTemplateHandler())
	// Owner and Admin (#4605). PutTemplateHandler does not check the
	// caller's role itself; the contract_templates row policies hold the
	// same rule.
	ir.ExemptGated("PUT /api/practices/{practiceId}/contract-template",
		"upsert (ON CONFLICT ... DO UPDATE); replaces the template wholesale, so re-sending the same body is a no-op, or a 409 when it takes a suggestion the first send took",
		false, staffauth.OwnerAndAdmin, PutTemplateHandler())
	// The Practice-wide Contracts list (#2749): every Contract the reader can open, by
	// view. AnyStaff, with the contractor's attachment narrowing, and the
	// withholding of her amount and Signed PDF, enforced inside the
	// handler's own query and shaping (#973, ADR-0008).
	g.Get("/api/practices/{practiceId}/contracts", staffauth.AnyStaff, ListContractsHandler())
	// The same list read with its filters, cursor and search in a body, the
	// only way to search it (#1829). A read, so nothing to replay.
	ir.ExemptGated("POST /api/practices/{practiceId}/contracts/list",
		"a read sent as a POST so a Client's name stays out of the URL (#1829): it writes nothing, so a repeat has nothing to replay",
		false, staffauth.AnyStaff, SearchContractsHandler())
	// #2954: every Contract the list's view, search and period match, as a
	// CSV. Owner and Admin, the readers of the Practice's money leaving the
	// product, and limited as a heavy endpoint (docs/api-design.md section 6).
	ir.ExemptGated("POST /api/practices/{practiceId}/contracts/export",
		"a read whose one write is its audit row; a replay would store a book of Client names in the idempotency table",
		false, staffauth.OwnerAndAdmin, ExportContractsHandler())
	// #971: the mirror roll-up for a void a Doula has asked for but
	// nobody has decided yet -- same reach as the row above, since void
	// itself is Owner/Admin-only (#970).
	g.Get("/api/practices/{practiceId}/contracts/void-requests", staffauth.OwnerAndAdmin, VoidRequestsAwaitingHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/contracts/void-requests/list",
		"a read sent as a POST so a Client's name stays out of the URL (#1829): it writes nothing, so a repeat has nothing to replay",
		false, staffauth.OwnerAndAdmin, SearchVoidRequestsHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract",
		"guarded by contracts' unique constraint on engagement_id; a retry after the first succeeds hits the constraint and 409s rather than creating a duplicate Contract",
		true, staffauth.AnyStaff, PostContractHandler())
	// Contract read (narrowed by attachment for a contractor, same as
	// above): #282 retired the scope-vs-money split #231 built here, so
	// GetContractHandler now returns the whole Contract to any reader who
	// reaches the Engagement at all. The mount stays AnyStaff.
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/contract", staffauth.AnyStaff, GetContractHandler())
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/contract/sold-as", staffauth.AnyStaff, GetContractSoldAsHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/engagements/{engagementId}/contract",
		"full-replace UPDATE of the Contract's merge field values; re-sending the same body is a no-op",
		true, staffauth.AnyStaff, PutContractHandler())
	// #967: overriding a Contract's rate-card-derived amount is Owner and
	// Admin only. #970 moved every Contract write's role to the mount, so
	// the declaration lives here rather than inside the handler. Not
	// attaching -- Owner and Admin bypass Attachment entirely.
	ir.ExemptGated("PUT /api/practices/{practiceId}/engagements/{engagementId}/contract/amount",
		"full-replace UPDATE of the Contract's amount; a retry with the same value changes nothing and records nothing new",
		false, staffauth.OwnerAndAdmin, PutContractAmountHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/send",
		"state-guarded (status != 'draft' -> 409); a retry after the first commit finds the Contract already sent and 409s instead of pushing the Client notification twice",
		true, staffauth.AnyStaff, PostSendContractHandler(pusher))
	// #2951: a reminder to the Client of a Sent Contract. Replayable, since a
	// repeat must not email her again; the same reach as send.
	ir.ReplayableGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/remind",
		true, staffauth.AnyStaff, PostRemindContractHandler(pusher))
	// #4718: an Owner or an Admin turns a Sent Contract back into a Draft.
	ir.ExemptGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/take-back",
		"state-guarded (status != 'sent' -> 409); a retry after the first commit finds a Draft and 409s instead of emailing the Client twice",
		true, staffauth.OwnerAndAdmin, PostTakeBackContractHandler())
	// Owner and Admin only (#282, #970): every Doula, employee or
	// contractor, is refused regardless of attachment, so this is exactly
	// the case AttachingWrite's reach test cannot express -- reach and
	// role are two different questions here. Replayable (#4433): it can void
	// Invoices with the Contract, and a retry reads what the first one did.
	ir.ReplayableGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void",
		true, staffauth.OwnerAndAdmin, PostVoidContractHandler(voidInvoices))
	// #4284: hours added to a Signed Contract for the Client to agree to.
	// Owner and Admin, as every change to a Contract's price is. Adding is
	// Replayable: a repeat must not queue a second mail once the first hours
	// are agreed to.
	ir.ReplayableGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/added-hours",
		true, staffauth.OwnerAndAdmin, PostAddedHoursHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/added-hours/{addedHoursId}/withdraw",
		"state-guarded (state != 'waiting' -> 409); a retry after the first commit 409s instead of withdrawing twice",
		true, staffauth.OwnerAndAdmin, PostWithdrawAddedHoursHandler())
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/contract/added-hours/{addedHoursId}/pdf", staffauth.AnyStaff, GetSignedAddedHoursPDFHandler(store))
	// #971: a Doula who reaches the Engagement at all -- the same AnyStaff
	// reach Create/Send/Edit already carry -- asks for a Signed Contract
	// to be voided instead of voiding it herself, which #970 refuses her.
	// State-guarded (status != 'signed' -> 409) and guarded again by the
	// one-open-per-requester unique index (-> 409), so a retry after the
	// first commit never opens a second request.
	ir.ExemptGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void-request",
		"state-guarded (status != 'signed' -> 409) and unique-constraint-guarded (one open request per requester -> 409)",
		true, staffauth.AnyStaff, PostVoidRequestHandler())
	// The other half of #971's ask: an Owner or an Admin declines one
	// specific open request. Owner and Admin only, same as Void itself;
	// attaching=true the same way Void's own mount line is -- an Owner or
	// Admin reaches every Engagement regardless, so AttachingWrite's
	// reach test is always satisfied for them and never mints an
	// accrued attachment (attachActor is a no-op for anyone but a plain
	// Doula), but registering it keeps write_gate_guardrail_test.go's
	// "every mutating {engagementId} route accounted for" sweep honest
	// without a second exemption entry.
	ir.ExemptGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/void-request/{requestId}/decline",
		"state-guarded (status != 'open' -> 404, naming a request already decided or unknown)",
		true, staffauth.OwnerAndAdmin, PostVoidRequestDeclineHandler())
	// The Signed PDF is a rendered, unredactable document -- it can't be
	// split into scope/money views the way the JSON Contract read can, so
	// it follows the money row wholesale: Owner, Admin, and an employed
	// Doula (ADR-0008 as amended by #282), refused in-handler for a
	// contractor since her fee is never on this document at all. Mount
	// stays AnyStaff; GetSignedContractPDFHandler enforces the refusal.
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/contract/pdf", staffauth.AnyStaff, GetSignedContractPDFHandler(store))

	g.OpenGet("/api/portal/engagements/{engagementId}/contract", clientauth.PortalPopulation,
		ClientGetContractHandler().Through(clientauth.Middleware(db)))
	// #1924: state-guarded like the Staff transitions Exempt covers, but
	// Replayable on purpose -- a Client whose response dropped after the
	// signature committed would otherwise press again and be refused with
	// a 409 for a Contract she has signed. The replay gives her the first
	// response instead. PortalReplayable applies clientauth.Middleware.
	ir.PortalReplayable("POST /api/portal/engagements/{engagementId}/contract/sign", ClientPostSignContractHandler(store))
	ir.PortalExempt("POST /api/portal/engagements/{engagementId}/contract/open",
		"guarded on opened_at being null, so a retry changes and records nothing",
		ClientPostOpenContractHandler().Through(clientauth.Middleware(db)))
	g.OpenGet("/api/portal/engagements/{engagementId}/contract/pdf", clientauth.PortalPopulation,
		ClientGetSignedContractPDFHandler(store).Through(clientauth.Middleware(db)))
	ir.PortalReplayable("POST /api/portal/engagements/{engagementId}/contract/added-hours/sign", ClientPostSignAddedHoursHandler(store))
	g.OpenGet("/api/portal/engagements/{engagementId}/contract/added-hours/{addedHoursId}/pdf", clientauth.PortalPopulation,
		ClientGetSignedAddedHoursPDFHandler(store).Through(clientauth.Middleware(db)))
}
