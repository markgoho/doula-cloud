// Package payments owns a Practice's Stripe Connect linkage -- the
// Client -> Practice side of DoulaCloud's Stripe integration, distinct
// from billing's Practice -> DoulaCloud side. #79 establishes the schema
// (columns on practices, mirroring billing's stripe_customer_id pattern),
// the Client Stripe-client port, and Owner-only onboarding via a
// Stripe-hosted Account Link. #80 adds the webhook that keeps the
// capability state live. #81/#82 add Invoice raising; since ADR-0076 a card
// payment is a PaymentIntent on the connected account.
//
// #247 moved the account leg from Stripe's Accounts v1 to Accounts v2:
// Stripe refuses to create v1 accounts for new integrations. A v2 Account
// carries named *configurations* rather than a single `type`, and this
// package uses exactly one of them, `merchant` -- the Merchant of Record
// shape that direct charges require, matching the Params.StripeAccount
// header every PaymentIntent call sets. The PaymentIntent and Refund calls
// stay on v1 APIs, which accept a v2 account id unchanged.
package payments

import (
	"context"
	"time"

	"doula-cloud/api/internal/cardpayments"
	"doula-cloud/api/internal/stripemode"
)

// diffKeyAmountCents is the Activity-log diff key every money-moving
// write in this package marshals its amount under (raising an Invoice,
// recording a Payment, reversing one) -- named once so golangci-lint's
// goconst threshold, crossed once #945 added a third call site, sees a
// deliberate constant instead of a repeated literal.
const diffKeyAmountCents = "amountCents"

// diffKeyDueOn is the diff key raising an Invoice records its due day
// under, YYYY-MM-DD in the Practice's zone (#2828).
const diffKeyDueOn = "dueOn"

// diffKeyPart and diffKeyParts are the diff keys an Invoice raised by a
// payment schedule (#3939) carries: which of the schedule's Invoices it is,
// counted from 1, and how many the schedule made.
const (
	diffKeyPart  = "part"
	diffKeyParts = "parts"
)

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
//
// The signature of every method that touches a Client's payment is its whole
// contract (ADR-0076): it takes only an amount, a currency, an id or an
// idempotency key, with no parameter that could carry a name, an email, a
// description, a reason, a note or any other personal or health information
// to Stripe, so none can be sent.
type Client interface {
	// CreateAccount creates a Stripe Connect v2 Account with the merchant
	// configuration for practiceID and returns its Stripe account id.
	// Called at most once per Practice -- the caller persists the id on
	// practices.stripe_connect_account_id and reuses it on every later
	// onboarding attempt.
	//
	// profile.PracticeName becomes the Account's display_name, which is
	// what a Client sees as the Practice's name on her payment. Without it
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
	// CreateRefund returns amountCents of paymentIntentID to the Client's card
	// on accountID's connected account (#3425, ADR-0076) and reports the
	// Stripe Refund's id, which DoulaCloud stores on its own Refund row and
	// matches refund.created's echo by. The caller derives idempotencyKey
	// from the Payment and what it has already returned, so a retried call
	// returns the Refund the first one made. Stripe enforces its own cap on
	// what a PaymentIntent can return.
	CreateRefund(ctx context.Context, accountID, paymentIntentID string, amountCents int64, idempotencyKey string) (refundID string, err error)
	// CreatePaymentIntent creates the PaymentIntent a Client pays one Invoice
	// with, on accountID's connected account (#3424, ADR-0076): a direct
	// charge for amountCents in currency with automatic payment methods, and
	// nothing else. idempotencyKey is derived by the caller from the Invoice
	// id, so a retried call returns the PaymentIntent the first one made.
	CreatePaymentIntent(ctx context.Context, accountID string, amountCents int64, currency, idempotencyKey string) (PaymentIntent, error)
	// RetrievePaymentIntent reads paymentIntentID on accountID's connected
	// account: the pay screen's second and later visits hand back the same
	// PaymentIntent's client secret, and its status says whether it can
	// still be paid.
	RetrievePaymentIntent(ctx context.Context, accountID, paymentIntentID string) (PaymentIntent, error)
	// CancelPaymentIntent cancels paymentIntentID on accountID's connected
	// account (#3426, ADR-0076), so a Client can no longer pay an Invoice
	// that a Staff member has just recorded a Payment against, voided or
	// written off.
	CancelPaymentIntent(ctx context.Context, accountID, paymentIntentID string) error
	// VerifyWebhookSignature verifies payload was sent by Stripe using
	// secret and the Stripe-Signature header value sigHeader, returning
	// the decoded event's raw JSON on success. This is the v1 *snapshot*
	// event path only -- it carries the payment_intent.* and refund.created
	// events a connected account sends in the v1 shape. stripe.ConstructEvent rejects a v2 thin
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
	// Origin is the Stripe account the event came from, set once it is
	// verified.
	Origin stripemode.Origin
}

// PaymentIntent is what CreatePaymentIntent and RetrievePaymentIntent read
// about one PaymentIntent: its id, the client secret the Payment Element is
// mounted with (a bearer credential for one payment, never stored), and its
// status, and the type of the payment method attached to it ("card",
// "us_bank_account"), "" when none is.
type PaymentIntent struct {
	ID                string
	ClientSecret      string
	Status            PaymentIntentStatus
	PaymentMethodType string
}

// PaymentIntentStatus is the status Stripe reports for a PaymentIntent. Only
// the three this package acts on are named: processing is money on its way (a
// bank debit, for days, #2225), succeeded is money taken, and canceled can no
// longer be paid. Any other value means it can still be paid.
type PaymentIntentStatus string

// The PaymentIntent statuses this package acts on.
const (
	PaymentIntentStatusProcessing PaymentIntentStatus = "processing"
	PaymentIntentStatusSucceeded  PaymentIntentStatus = "succeeded"
	PaymentIntentStatusCanceled   PaymentIntentStatus = "canceled"
)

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
	// Origin is the Stripe account the event came from, set once it is
	// verified.
	Origin stripemode.Origin
}
