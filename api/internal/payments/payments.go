// Package payments owns a Practice's Stripe Connect linkage -- the
// Client -> Practice side of DoulaCloud's Stripe integration, distinct
// from billing's Practice -> DoulaCloud side. #79 establishes the schema
// (columns on practices, mirroring billing's stripe_customer_id pattern),
// the Client Stripe-client port, and Owner-only onboarding via a
// Stripe-hosted Account Link. #80 adds the webhook that keeps the
// capability state live. #81/#82 add Invoice creation.
//
// #247 moved the account leg from Stripe's Accounts v1 to Accounts v2:
// Stripe refuses to create v1 accounts for new integrations. A v2 Account
// carries named *configurations* rather than a single `type`, and this
// package uses exactly one of them, `merchant` -- the Merchant of Record
// shape that direct charges require, matching the Params.StripeAccount
// header every Invoice call already sets. The Invoice leg stays on v1
// APIs, which accept a v2 account id unchanged.
package payments

import (
	"context"
	"errors"
	"time"

	"doula-cloud/api/internal/cardpayments"
)

// InvoiceLineItemDescription is the fixed line-item description and
// Stripe statement descriptor every Invoice uses -- unconditional, not a
// default, per #78's no-PHI-to-Stripe rule (a Client's identity must
// never be paired with anything that implies a health condition, on the
// Stripe dashboard, a card statement, or the invoice email). Passed
// through the Client port as an explicit parameter, rather than baked
// into StripeAPIClient.CreateInvoice alone, so PostInvoiceHandler's tests
// can assert -- via FakeClient -- that this constant, and nothing
// request-supplied, is what actually reaches Stripe.
const InvoiceLineItemDescription = "Professional services"

// diffKeyAmountCents is the Activity-log diff key every money-moving
// write in this package marshals its amount under (raising an Invoice,
// recording a Payment, reversing one) -- named once so golangci-lint's
// goconst threshold, crossed once #945 added a third call site, sees a
// deliberate constant instead of a repeated literal.
const diffKeyAmountCents = "amountCents"

// diffKeyDueOn is the diff key raising an Invoice records its due day
// under, YYYY-MM-DD in the Practice's zone (#2828).
const diffKeyDueOn = "dueOn"

// CapabilityStatus is cardpayments.Status, under the name this package's
// Stripe port uses for it. Restricted's outstanding items are
// AccountStatus.RequirementsDue.
type CapabilityStatus = cardpayments.Status

// The four values Stripe's capability `status` field takes.
const (
	CapabilityActive      = cardpayments.Active
	CapabilityPending     = cardpayments.Pending
	CapabilityRestricted  = cardpayments.Restricted
	CapabilityUnsupported = cardpayments.Unsupported
)

// AccountStatus mirrors the subset of Stripe's v2 Account object payments
// cares about, and is what practices.stripe_connect_card_payments_status,
// stripe_connect_payouts_status and stripe_connect_requirements_due hold
// (00029_stripe_connect_accounts_v2.sql).
//
// CardPayments is
// configuration.merchant.capabilities.card_payments.status -- whether the
// Practice can be paid by card at all, replacing v1's charges_enabled.
// Payouts is
// configuration.merchant.capabilities.stripe_balance.payouts.status --
// whether that money can reach the Practice's bank, replacing v1's
// payouts_enabled. They move independently: an account can take cards
// while its payouts are still restricted.
//
// RequirementsDue is what replaces v1's details_submitted, which has no v2
// equivalent. It holds the `description` of every requirements entry still
// awaiting the account holder -- dotted Stripe field paths such as
// "configuration.merchant.mcc". Empty means nothing is outstanding.
type AccountStatus struct {
	CardPayments    CapabilityStatus
	Payouts         CapabilityStatus
	RequirementsDue []string
}

// requirementsOrEmpty normalizes a possibly-nil RequirementsDue to an
// empty slice -- what both the NOT NULL column and the never-null JSON
// field need, decided in one place rather than at each call site.
func requirementsOrEmpty(requirements []string) []string {
	if requirements == nil {
		return []string{}
	}
	return requirements
}

// Client is the seam over the outbound Stripe API calls the payments
// package needs across all of #78 -- Connect account linkage (#79),
// webhook signature verification (#80), and Invoicing (#81/#82) -- so
// tests can inject a fake instead of reaching a real Stripe account.
// StripeAPIClient is the production, stripe-go-backed implementation.
// Mirrors billing.StripeClient's shape (a small interface around exactly
// the calls the package needs, not the whole SDK), but is defined for the
// whole feature up front per #79's ticket body, not grown incrementally --
// #79 landed CreateInvoice and FinalizeInvoice as stubs (returning
// errInvoicingNotImplemented) purely so StripeAPIClient satisfied this
// interface before #81 built them for real.
//
// Unlike billing.StripeClient, webhook signature verification is part of
// this port rather than called directly via stripe.ConstructEvent -- #78's
// spec explicitly asks for it to be injectable here, since #80's Connect
// webhook handler also needs to disambiguate events by connected account,
// not just verify them.
//
// billing.StripeClient (#77) predates this ticket but covers a narrower,
// non-overlapping set of calls (Customer + Checkout Session, for the
// Practice -> DoulaCloud billing relationship) -- not an equivalent port,
// so this is a second, separate Stripe-client seam rather than a reuse of
// billing's. Any later ticket needing this same shape of thing (an
// outbound Stripe API port) should reuse this Client interface rather than
// inventing a third one.
type Client interface {
	// CreateAccount creates a Stripe Connect v2 Account with the merchant
	// configuration for practiceID and returns its Stripe account id.
	// Called at most once per Practice -- the caller persists the id on
	// practices.stripe_connect_account_id and reuses it on every later
	// onboarding attempt.
	//
	// profile.PracticeName becomes the Account's display_name, which is
	// what a Client sees as the "From" on their hosted invoice. Without it
	// Stripe falls back to the statement descriptor, and the Client is
	// billed by something like "DOULA.CLOU" rather than the Practice they
	// hired (found in #247's walk).
	//
	// The rest of the profile is what #442 stops Stripe's hosted form
	// having to ask her -- the website, the industry, the product
	// description and the card-statement text. See AccountProfile for what
	// the Sandbox walk showed each one removes.
	CreateAccount(ctx context.Context, profile AccountProfile) (accountID string, err error)
	// CreateAccountLink creates a single-use Stripe v2 Account Link for
	// accountID's hosted merchant onboarding flow, tagged so its
	// return/refresh redirects land back on practiceID's payments settings
	// screen. Returns the onboarding URL the Owner's browser should be
	// sent to.
	CreateAccountLink(ctx context.Context, accountID, practiceID string) (onboardingURL string, err error)
	// RetrieveAccount fetches accountID's current capability statuses and
	// outstanding requirements directly from Stripe. It serves two
	// callers: GetConnectStatusHandler's on-demand read (#79 --
	// deliberately not backed by the persisted columns), and the account
	// webhook, which gets only an account id from a thin event and must
	// fetch the state itself (#247).
	// Implementations should return a non-nil (possibly empty)
	// RequirementsDue; callers still pass it through requirementsOrEmpty
	// rather than trusting that, since
	// practices.stripe_connect_requirements_due is NOT NULL.
	RetrieveAccount(ctx context.Context, accountID string) (AccountStatus, error)
	// CreateCustomer creates a Stripe Customer on accountID's connected
	// account, carrying the Client's name and email and nothing else -- no
	// metadata, per #78's no-PHI-to-Stripe rule.
	//
	// It is separate from CreateInvoice because a Client has at most one
	// Stripe Customer per connected account (#780,
	// client_stripe_customers): the caller resolves that mapping first and
	// reaches this only when the Client has no Customer on the account
	// yet. Nothing here decides whether a Customer is needed -- the
	// database does, which is what lets a simulation run pre-create the
	// Customer against a test clock and leave the product with nothing to
	// create.
	CreateCustomer(ctx context.Context, accountID, customerEmail, customerName string) (customerID string, err error)
	// CreateInvoice creates a Stripe Invoice (draft, not yet finalized) on
	// behalf of accountID's connected account, billing customerID
	// amountCents for a single line item read as description (always
	// InvoiceLineItemDescription in production). Returns the created
	// Invoice's id.
	//
	// customerID is resolved by the caller, never created here: see
	// CreateCustomer.
	//
	// dueAt (#768) is the exact instant the Invoice falls due, computed
	// once by the caller from the Practice's payment terms and stored on
	// the invoices row unchanged. It is passed as a date rather than a
	// day count on purpose: a day count would let Stripe derive its own
	// due date from its own clock, so the date printed on the Client's
	// hosted invoice and the date the Practice's book ages against could
	// differ by a day and neither would be wrong.
	CreateInvoice(ctx context.Context, accountID, customerID, description string, amountCents int64, dueAt time.Time) (invoiceID string, err error)
	// DeleteCustomer deletes customerID on accountID's connected account.
	// #394's erasure calls it first, before any redaction: Stripe's own
	// recommendation, because a deleted Customer cannot take on new
	// transactions that would push the redaction eligibility date out
	// again. A Customer Stripe does not know is success, not an error --
	// a retried erasure must be a no-op.
	DeleteCustomer(ctx context.Context, accountID, customerID string) error
	// CreateRedactionJob asks Stripe to redact customerID and every
	// transaction under it, on accountID's connected account. Stripe
	// will not redact most transactions until 90 days after they are
	// taken, so the caller must not reach this before that date --
	// erasure schedules it rather than attempting it (ADR-0027).
	CreateRedactionJob(ctx context.Context, accountID, customerID string) (jobID string, err error)
	// FinalizeInvoice finalizes invoiceID on accountID's connected
	// account, making it payable, and returns its hosted payment page URL
	// and Stripe's own human-readable `number` -- assigned only at
	// finalization, which is why #271's by-hand Invoice reference and this
	// one are captured at two different points in PostInvoiceHandler
	// rather than both up front.
	FinalizeInvoice(ctx context.Context, accountID, invoiceID string) (hostedInvoiceURL, number string, err error)
	// PayOutOfBand marks invoiceID paid on accountID's connected account
	// with no charge, via Stripe's own paid_out_of_band flag (#271) -- how
	// recording a manual Payment against a Stripe-backed Invoice keeps
	// Stripe's own copy in step with DoulaCloud's rather than leaving a
	// live hosted link a Client could still pay a second time. Firing this
	// schedules Stripe's own invoice.paid webhook echo back at
	// PostConnectWebhookHandler; handleInvoicePaid's already-paid guard is
	// what keeps that echo from writing a second payments row.
	PayOutOfBand(ctx context.Context, accountID, invoiceID string) error
	// IssueRefundCreditNote returns amountCents of invoiceID to the Client
	// on accountID's connected account (#1009), and reports the Stripe id
	// that identifies the return.
	//
	// A credit note is the object, never a bare Refund against the charge.
	// That is not a preference: verified in the Sandbox before this was
	// built (#1009's issue comment), a bare refund leaves Stripe's own
	// Invoice record untouched -- post_payment_credit_notes_amount stays
	// where it was while the money leaves -- so Stripe's invoice and
	// Stripe's money disagree. A credit note keeps them in step, and
	// leaves the Invoice at 'paid' either way.
	//
	// outOfBand picks which of the two amounts the credit note carries,
	// and it follows the Payment being returned rather than the Invoice's
	// rail. False means Stripe still holds the money (a card Payment
	// collected through the hosted invoice): refund_amount, and Stripe
	// creates and settles the Refund object itself. True means Stripe
	// never held it (a Payment recorded against a Stripe-backed Invoice
	// with paid_out_of_band, #271): out_of_band_amount, which moves no
	// money and only records that the Practice returned it herself.
	//
	// The returned reference is the Refund object's id when the credit
	// note created one, and the credit note's own id when it did not. It
	// is the payments row's audit trail and also the echo key the Connect
	// webhook dedupes on -- see handleCreditNoteCreated.
	//
	// Stripe enforces its own cap ("must not exceed the remaining
	// creditable amount"), so a caller that has already checked the local
	// remaining amount has a second backstop on this rail; the by-hand
	// rail, which never reaches this call, has only the local one.
	IssueRefundCreditNote(ctx context.Context, accountID, invoiceID string, amountCents int64, outOfBand bool) (reference string, err error)
	// RetrieveInvoicePaymentReference reports the Stripe id that identifies
	// how invoiceID was actually paid -- the PaymentIntent id -- for the
	// payments row's audit trail.
	//
	// It is a separate call because the invoice.paid *event* no longer
	// carries it. Under API version 2026-07-29.dahlia an Invoice object has
	// no payment_intent and no charge field at all; the mapping moved to
	// the InvoicePayment object, which webhook payloads never include
	// (verified against the Sandbox, #247). Returns an empty string, and no
	// error, if Stripe reports no payment for the invoice -- a missing
	// reference must not fail an otherwise good webhook.
	RetrieveInvoicePaymentReference(ctx context.Context, accountID, invoiceID string) (reference string, err error)
	// RetrieveInvoiceFailedAttempt reads what the invoice.payment_failed
	// webhook needs about invoiceID's latest attempt (#2224, #2225): the
	// Stripe payment method type of the attempt that most recently failed
	// -- "card", "us_bank_account" and so on, "" when Stripe names none --
	// and whether the newest attempt is instead waiting on her, a redirect
	// method (Klarna) or a card's 3-D Secure check she has not finished.
	// Stripe sends invoice.payment_failed beside
	// invoice.payment_action_required for that case too (seen in the
	// Sandbox on #2225), and nothing has failed. The event names neither
	// fact, for the reason RetrieveInvoicePaymentReference gives.
	RetrieveInvoiceFailedAttempt(ctx context.Context, accountID, invoiceID string) (FailedAttempt, error)
	// RetrievePaymentIntentInvoice reports which Invoice paymentIntentID
	// pays on accountID's connected account, with the PaymentIntent's
	// status as it is now and its method type, for the
	// payment_intent.processing webhook (#2225). Under API version
	// 2026-07-29.dahlia a PaymentIntent names no Invoice, so the answer is
	// read from the InvoicePayment list filtered by the PaymentIntent.
	// Returns the zero value, and no error, when Stripe lists no Invoice
	// for it.
	RetrievePaymentIntentInvoice(ctx context.Context, accountID, paymentIntentID string) (InvoicePaymentIntent, error)
	// RetrieveInvoiceClientSecret reads the Payment Element's client secret
	// for a finalized invoiceID on accountID's connected account: the
	// PaymentIntent's `client_secret`, exposed on the Invoice as
	// `confirmation_secret` when it is retrieved with that field expanded
	// (#980, #1020). Mounting the Element with this secret and
	// `stripeAccount` pays the Invoice as a direct charge, and the same
	// `invoice.paid` event follows as when it is paid on Stripe's hosted page.
	//
	// It is a live call on every use and its result is a bearer credential
	// for one payment, so it is never stored and never part of the Invoice
	// read (#1011). An empty secret is an error: an Invoice that carries none
	// is not payable, and the caller must not hand the browser a blank one.
	RetrieveInvoiceClientSecret(ctx context.Context, accountID, invoiceID string) (clientSecret string, err error)
	// CreatePaymentIntent creates the PaymentIntent a Client pays one Invoice
	// with, on accountID's connected account (#3424, ADR-0076): a direct
	// charge for amountCents in currency with automatic payment methods, and
	// nothing else. The signature is the whole contract -- there is no
	// parameter that could carry a name, an email, a description or any
	// other personal or health information to Stripe, so none can be sent.
	// idempotencyKey is derived by the caller from the Invoice id, so a
	// retried call returns the PaymentIntent the first one made.
	CreatePaymentIntent(ctx context.Context, accountID string, amountCents int64, currency, idempotencyKey string) (PaymentIntent, error)
	// RetrievePaymentIntent reads paymentIntentID on accountID's connected
	// account: the pay screen's second and later visits hand back the same
	// PaymentIntent's client secret, and its status says whether it can
	// still be paid.
	RetrievePaymentIntent(ctx context.Context, accountID, paymentIntentID string) (PaymentIntent, error)
	// VerifyWebhookSignature verifies payload was sent by Stripe using
	// secret and the Stripe-Signature header value sigHeader, returning
	// the decoded event's raw JSON on success. This is the v1 *snapshot*
	// event path only -- it carries the Invoice events surface B still
	// receives in the v1 shape. stripe.ConstructEvent rejects a v2 thin
	// event outright, so account events go through ParseAccountEvent
	// instead.
	VerifyWebhookSignature(payload []byte, sigHeader, secret string) (WebhookEvent, error)
	// ParseAccountEvent verifies payload as a Stripe v2 *thin* event
	// notification, delivered to an event destination rather than a v1
	// webhook endpoint. A thin notification carries no object -- only an
	// id, a type, and a reference to the resource that changed -- so this
	// returns the account id to fetch rather than any capability state.
	ParseAccountEvent(payload []byte, sigHeader, secret string) (AccountEvent, error)
}

// AccountEvent is a verified v2 thin event notification about one Connect
// account: its id (for the same stripe_webhook_events idempotency the
// snapshot path uses), its type, and the account the change concerns,
// read off the notification's related_object. There is no payload to
// unmarshal -- Stripe sends none, by design, so the handler calls
// RetrieveAccount for the current state. Created is Stripe's own time for
// the event, kept on the history row (#1812) beside the time it was
// processed, because a retried delivery can arrive long after it.
type AccountEvent struct {
	ID        string
	Type      string
	AccountID string
	Created   time.Time
	Livemode  bool
}

// FailedAttempt is what Client.RetrieveInvoiceFailedAttempt reads about
// an Invoice's latest attempt to be paid.
type FailedAttempt struct {
	PaymentMethodType string
	AwaitingAction    bool
}

// InvoicePaymentIntent is what Client.RetrievePaymentIntentInvoice reads
// about one PaymentIntent (#2225): the Stripe Invoice it pays ("" when it
// pays none), its status at the moment it was asked -- which is what
// tells a late delivery of payment_intent.processing from a payment
// still on its way -- and its payment method type ("us_bank_account"),
// "" when Stripe names none.
type InvoicePaymentIntent struct {
	StripeInvoiceID   string
	Status            string
	PaymentMethodType string
}

// PaymentIntent is what CreatePaymentIntent and RetrievePaymentIntent read
// about one PaymentIntent: its id, the client secret the Payment Element is
// mounted with (a bearer credential for one payment, never stored), and its
// status, and the type of the payment method attached to it ("card",
// "us_bank_account"), "" when none is.
type PaymentIntent struct {
	ID                string
	ClientSecret      string
	Status            string
	PaymentMethodType string
}

// WebhookEvent is the subset of a verified Stripe event #80's Connect
// webhook handler needs: its id (for idempotency, mirroring
// stripe_webhook_events), its type, the connected account it occurred on,
// and its raw object payload to unmarshal further.
type WebhookEvent struct {
	ID       string
	Type     string
	Account  string
	Data     []byte
	Livemode bool
}

// errRetiredPortMethod is what a Stripe Invoice call no one makes any more
// returns until #3425 and #3428 delete it from the port.
var errRetiredPortMethod = errors.New("payments: this Stripe call is no longer made")
