package payments

import (
	"database/sql"

	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/tasknudge"
)

// Mount registers Stripe Connect account creation and status, per-Engagement
// Invoice creation and history, the Practice-wide Invoice list (#265), and
// the Client portal's own Invoice reads (#1011).
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, clients stripemode.Pair[Client], enq tasknudge.Enqueuer, db *sql.DB, publishableKeys stripemode.Pair[string]) {
	// Owner-only declared here rather than checked in PostConnectHandler
	// (#1028, following #970, #990 and #1016): connecting the rail the
	// Practice is paid on is the Owner's act outright, not a reach
	// question, so the route table is where the rule belongs.
	ir.ExemptGated("POST /api/practices/{practiceId}/payments/connect",
		"lazily creates the Stripe Connect account and reuses the stored account id on any retry, row-locked against a concurrent create; a duplicate call resumes the same account, not a second one",
		false, staffauth.OwnerOnly, PostConnectHandler(clients))
	// Connect state rides the same row as the money it carries: ADR-0008's
	// read table gives "Stripe Connect state" to an Owner and an Admin and
	// to nobody else (#267), for the reason it already gives Invoice
	// history and the Credit ledger the same pair -- an Admin covers the
	// business side of a Practice, and this is the state of the rail her
	// Invoices are paid on. Reading is Owner-or-Admin; starting or
	// resuming hosted onboarding stays Owner-only above.
	g.Get("/api/practices/{practiceId}/payments/connect", staffauth.OwnerAndAdmin, GetConnectStatusHandler(clients))
	// #1812: the Owner's return from Stripe's form, recorded on the
	// server because only the browser sees the landing. Owner-only, the
	// same as starting onboarding above: only an Owner is sent to the
	// form, so only an Owner comes back from it.
	ir.ExemptGated("POST /api/practices/{practiceId}/payments/connect/return",
		"appends one activity row per landing and changes no state; a retry records a second landing, and the reader picks the landing it needs by time",
		false, staffauth.OwnerOnly, PostConnectReturnHandler())
	// #917 (ADR-0035): telling every Owner the account still has to be
	// connected. Same Owner-and-Admin pair as the read directly above,
	// and for the same reason -- being allowed to see that the account is
	// unfinished is what makes a person able to say so. State-guarded
	// rather than money-creating: it refuses a Practice that already has
	// a Stripe account and refuses a second ask inside its cooldown, so a
	// retry after the first success 409s instead of mailing twice.
	// ExemptGated, not Replayable, on the same rule the void/write-off
	// pair below follows.
	ir.ExemptGated("POST /api/practices/{practiceId}/payments/connect/nudge",
		"refuses a Practice that has already connected Stripe and a second nudge inside its cooldown, so a retry 409s instead of mailing every Owner twice",
		false, staffauth.OwnerAndAdmin, PostConnectNudgeHandler(enq))
	// Newly wrapped (2026 idempotency-stance review): every call inserts a
	// new invoices row, with no dedup guard -- a double-click billed the
	// Client twice. Money-creating, same as the six routes already wrapped
	// below.
	//
	// attaching=true (#947): raising an Invoice stays open to any Staff
	// with reach -- no role gate, matching Contract's own default (#68)
	// -- but it never carried the attaching-write reach test every other
	// Engagement-scoped write does (ADR-0008), so a contractor with no
	// granted attachment could raise an Invoice on any Engagement at the
	// Practice. AttachingWrite closes that: an unattached contractor now
	// 404s the same way she already does on a Contract write.
	ir.Replayable("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices", true, PostInvoiceHandler(enq))
	// #4285: what an Invoice would fill in with from hours worked. A POST so
	// the days a Client had care stay out of the URL (docs/api-design.md).
	// Whoever may raise the Invoice may read it.
	ir.ExemptGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices/hours",
		"a read sent as a POST so the days of a Client's Visits stay out of the URL: it writes nothing, so a repeat has nothing to replay",
		false, staffauth.AnyStaff, PostInvoiceHoursHandler())
	// #3939: several Invoices on one Contract in one request. Owner and
	// Admin, narrower than raising one: a schedule commits the Client to
	// what is owed over months. Money-creating, so Replayable.
	ir.ReplayableGated("POST /api/practices/{practiceId}/engagements/{engagementId}/contract/payment-schedule", true, staffauth.OwnerAndAdmin, PostPaymentScheduleHandler(enq))
	// Invoice history: Owner, Admin, and an employed Doula read it with its
	// money (ADR-0008's money row as amended by #282). A contractor reads
	// each Invoice's dates and status and no money, as a shape of its own,
	// on an Engagement she holds a granted attachment on (#2094, ADR-0008's
	// amendment of 2026-10-26). GetInvoicesHandler chooses the shape and
	// checks her reach in-handler, so the mount stays AnyStaff.
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/contract/invoices", staffauth.AnyStaff, GetInvoicesHandler())
	// #3478: whether a Medicaid Payer refuses Invoices here, read by the
	// raising screen. No role gate: every Staff member who may raise is told
	// why she cannot.
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/contract/invoices/medicaid-block", staffauth.AnyStaff, GetMedicaidBlockHandler())
	// One Invoice as a PDF (#3299): whoever reads its money. The handler
	// refuses a contractor, whose own list carries no amount.
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/contract/invoices/{invoiceId}/pdf", staffauth.AnyStaff, GetInvoicePDFHandler())
	// The Practice-wide Invoice list (#265): every Invoice the Practice
	// has billed, with the whole book's outstanding and paid totals, so
	// "who owes us money" is one screen rather than every Engagement
	// opened in turn. Same rule as per-Engagement Invoice history above --
	// Owner, Admin, and an employed Doula, refused in-handler for a
	// contractor. A contractor's own-fee narrowing has nothing to narrow
	// here -- an aggregate of the Practice's whole book is not a view of
	// her own Engagements -- so it stays where the per-Engagement Contract
	// read already puts it. ?doula= and ?mine=true (#3763) narrow the rows
	// and the totals together, for a reader who already reads the whole.
	g.Get("/api/practices/{practiceId}/invoices", staffauth.AnyStaff, GetPracticeInvoicesHandler())
	// #2746, #1829: the same list read with its view, cursor and search in a
	// body, the only way to search it -- the GET refuses ?search, since a
	// search can be a Client's name. A read, so nothing to replay.
	ir.ExemptGated("POST /api/practices/{practiceId}/invoices/list",
		"a read sent as a POST so a Client's name stays out of the URL (#1829): it writes nothing, so a repeat has nothing to replay",
		false, staffauth.AnyStaff, ListPracticeInvoicesHandler())
	// #2871: every Invoice the list's view, search, period and Doula match, as a
	// CSV. Owner and Admin, the readers of money leaving the product, and
	// limited as a heavy endpoint (docs/api-design.md section 6).
	ir.ExemptGated("POST /api/practices/{practiceId}/invoices/export",
		"a read whose one write is its audit row; a replay would store a book of Client names in the idempotency table",
		false, staffauth.OwnerAndAdmin, ExportPracticeInvoicesHandler())

	// Billing mode (#271): a Practice-level choice between billing through
	// Stripe and billing by hand. Reading is any Staff -- a Doula meets
	// this fact on the Invoice section, the same reasoning #270 already
	// applies to "whether the Practice can raise an Invoice at all".
	// Writing an already-established mode is Owner-only, by analogy to
	// Connect onboarding; the one-time initial set instead rides
	// PostInvoiceHandler's own request (billing_mode.go's own comment).
	// PUT is a full replacement, inherently idempotent (docs/api-design.md
	// section 3), so it goes through ExemptGated rather than Replayable.
	// Owner-only is declared here (#990, following #970's own move for
	// Contract writes): PutBillingModeHandler no longer calls
	// staffauth.RequireOwner itself.
	g.Get("/api/practices/{practiceId}/payments/billing-mode", staffauth.AnyStaff, GetBillingModeHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/payments/billing-mode",
		"full-replacement PUT, inherently idempotent (docs/api-design.md section 3); no Idempotency-Key applies",
		false, staffauth.OwnerOnly, PutBillingModeHandler())

	// Payment terms (#768): how many days after an Invoice is raised it
	// falls due, and so what the Practice's own book calls late. Reading
	// is any Staff, for the reason billing mode above gives -- a Doula
	// meets the due date on every Invoice she looks at. Writing is Owner
	// and Admin, the pair #282's write table already gives every other
	// money decision; declared here, not in-handler (#990). PUT is a full
	// replacement, inherently idempotent (docs/api-design.md section 3),
	// so ExemptGated rather than Replayable.
	g.Get("/api/practices/{practiceId}/payments/payment-terms", staffauth.AnyStaff, GetPaymentTermsHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/payments/payment-terms",
		"full-replacement PUT, inherently idempotent (docs/api-design.md section 3); no Idempotency-Key applies",
		false, staffauth.OwnerAndAdmin, PutPaymentTermsHandler())

	// Recording a Payment that did not come through Stripe (#271): Owner
	// and Admin only -- narrower than the read above, which #282 opened
	// to an employed Doula too. Reading a number and being allowed to set
	// one are different things (#282's own write table): only an Owner or
	// Admin records a Payment, overrides an amount, or voids/writes off
	// an Invoice, regardless of who may read it. Money-creating, so
	// Replayable like Invoice creation above: a double-click must not
	// record the same check twice. #990 moved the Owner-or-Admin rule from
	// an in-handler check to this declaration, through ReplayableGated --
	// PostManualPaymentHandler no longer calls
	// staffauth.RequireOwnerOrAdmin itself.
	ir.ReplayableGated("POST /api/practices/{practiceId}/invoices/{invoiceId}/payments", false, staffauth.OwnerAndAdmin, PostManualPaymentHandler(clients))

	// Reversing a manually recorded Payment (#945): Owner and Admin only,
	// the same gate recording one already carries -- an additive row in
	// the same append-only payments table, never an UPDATE or DELETE.
	// Money-moving, so Replayable like recording one: a double-click must
	// not reverse the same Payment twice (ActReversePayment's own
	// already-reversed check would 409 the retry regardless, but the
	// Idempotency-Key still replays the first response rather than
	// re-running the check). It is refused on no mode and sends nothing to
	// Stripe, so no Stripe client call is threaded through here.
	ir.ReplayableGated("POST /api/practices/{practiceId}/invoices/{invoiceId}/payments/{paymentId}/reverse", false, staffauth.OwnerAndAdmin, PostReversePaymentHandler())

	// Returning money a Client paid (#1009): Owner and Admin only, the same
	// gate recording a Payment carries -- #1009's own criterion is that
	// the two match. Money-moving, so Replayable: a double-click must not
	// return the same deposit twice. That matters more here than on the
	// reversal above, because nothing else would catch it -- a Payment may
	// carry several partial Refunds, so a second identical request is not
	// refused on its face the way a second reversal is. The Stripe client
	// is threaded through, unlike reversal, because a Refund of a card
	// Payment is made at Stripe first.
	ir.ReplayableGated("POST /api/practices/{practiceId}/invoices/{invoiceId}/payments/{paymentId}/refund", false, staffauth.OwnerAndAdmin, PostRefundPaymentHandler(clients))

	// Void and write-off (#271) exist only so a by-hand Invoice -- which
	// nothing else in the model ever moves out of 'open' -- is not stuck
	// there forever on a mistyped amount. Both are state-guarded
	// transitions, refused unless the Invoice is still 'open' and by-hand,
	// so a retry after the first success 409s rather than repeating the
	// effect -- ExemptGated, not Replayable. #990 moved both handlers'
	// shared Owner-or-Admin check (transitionByHandInvoice) from in-handler
	// to these two declarations.
	ir.ExemptGated("POST /api/practices/{practiceId}/invoices/{invoiceId}/void",
		"refuses unless the Invoice is open and by-hand, so a retry 409s instead of voiding twice",
		false, staffauth.OwnerAndAdmin, PostVoidInvoiceHandler(clients))
	ir.ExemptGated("POST /api/practices/{practiceId}/invoices/{invoiceId}/write-off",
		"refuses unless the Invoice is open and by-hand, so a retry 409s instead of writing off twice",
		false, staffauth.OwnerAndAdmin, PostWriteOffInvoiceHandler(clients))

	// Reminding the Client of an unpaid Invoice (#3299): Owner and Admin, who
	// record what the Invoice is paid with. Replayable, since a retry must not
	// mail the Client twice.
	ir.ReplayableGated("POST /api/practices/{practiceId}/invoices/{invoiceId}/remind", false, staffauth.OwnerAndAdmin, PostRemindInvoiceHandler(enq))

	// Turning the reminders set with an Invoice on and off (#3299): the same
	// Owner and Admin who may send one by hand.
	ir.ExemptGated("PUT /api/practices/{practiceId}/invoices/{invoiceId}/reminders",
		"full-replacement PUT, inherently idempotent (docs/api-design.md section 3); no Idempotency-Key applies",
		false, staffauth.OwnerAndAdmin, PutInvoiceRemindersHandler())

	// The Client's own money read (#1011): her Invoices on the one
	// Engagement her session resolved, behind clientauth.Middleware and
	// never a Staff role. Reads only, so no idempotency.Router applies.
	g.OpenGet("/api/portal/engagements/{engagementId}/invoices", clientauth.PortalPopulation,
		ClientListInvoicesHandler().Through(clientauth.Middleware(db)))
	g.OpenGet("/api/portal/engagements/{engagementId}/invoices/{invoiceId}", clientauth.PortalPopulation,
		ClientGetInvoiceHandler().Through(clientauth.Middleware(db)))
	g.OpenGet("/api/portal/engagements/{engagementId}/invoices/{invoiceId}/receipt", clientauth.PortalPopulation,
		ClientGetReceiptHandler().
			Through(clientauth.Middleware(db)).
			Through(ratelimit.Wrap(db, "portal_invoice_receipt", clientReceiptRules)))
	// What the Payment Element mounts with (#1020): a live Stripe call per
	// use and a credential for one payment, so it is its own route, rate
	// limited as a heavy endpoint, and outside the Invoice read above.
	// Rate limited outermost so a refusal costs no session lookup.
	g.OpenGet("/api/portal/engagements/{engagementId}/invoices/{invoiceId}/payment", clientauth.PortalPopulation,
		ClientGetPaymentHandler(clients, publishableKeys).
			Through(clientauth.Middleware(db)).
			Through(ratelimit.Wrap(db, "portal_invoice_payment", clientPaymentRules)))
}
