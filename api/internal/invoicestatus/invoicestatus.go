// Package invoicestatus names an Invoice's stored lifecycle stages, the
// invoice_status enum of 00024_invoices.sql, and the two derived facts
// more than one package reads off an invoices row: whether it is still
// unsettled, and whether a payment on it is on its way. It imports
// nothing of this repo's own, so payments (which declares the moves
// between these stages, lifecycle.go) and the packages payments itself
// imports and so cannot import back -- client's erasure, practicedeletion,
// overdue -- all read one name instead of each restating the literals.
package invoicestatus

// Status is an Invoice's stored lifecycle stage. Every Invoice is born
// open, in either billing mode (#3424).
type Status string

// The four values of invoice_status.
const (
	// Open is billed and not yet collected.
	Open Status = "open"
	// Paid is collected. A refunded Invoice stays Paid, as Stripe's does
	// (00115_payment_refund.sql).
	Paid Status = "paid"
	// Uncollectible is written off: the Practice gave up collecting it.
	Uncollectible Status = "uncollectible"
	// Void is canceled: it is no longer owed and never was paid.
	Void Status = "void"
)

// All is every Status, in lifecycle order.
var All = []Status{Open, Paid, Uncollectible, Void}

// UnsettledExpr is whether an invoices row aliased i is still unsettled:
// Open, the one stage a Practice could still collect on. An unsettled Invoice refuses a Client's erasure and
// the Practice's deletion, so client's erasure eligibility and
// practicedeletion's precheck both read this one predicate.
const UnsettledExpr = `i.status = 'open'`

// PaymentOnItsWayExpr is whether a payment on an invoices row aliased i
// is on its way (#2225): payment_intent.processing set
// payment_processing_since, and only an open Invoice can carry it
// (invoices_processing_only_while_open, 00167). Every reader of the fact
// -- an Invoice list, the Client portal, the Clients list's rollup --
// reads this one expression.
const PaymentOnItsWayExpr = `(i.status = 'open' AND i.payment_processing_since IS NOT NULL)`

// PaymentFailedExpr is whether the last attempt to pay an open Invoice
// aliased i did not go through (#3446): payment_intent.payment_failed set
// payment_failed_at, and nothing has been tried or settled since. A bank
// debit that bounces days later is the case it exists for.
const PaymentFailedExpr = `(i.status = 'open' AND i.payment_processing_since IS NULL AND i.payment_failed_at IS NOT NULL)`
