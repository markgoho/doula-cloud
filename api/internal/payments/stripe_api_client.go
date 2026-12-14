package payments

import (
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"github.com/stripe/stripe-go/v86"
)

// StripeAPIClient is the production Client, backed by the real Stripe API
// via stripe-go -- the same bucket/pusher-vs-client shape as
// billing.StripeAPIClient.
type StripeAPIClient struct {
	client     *stripe.Client
	apiKey     string // kept for CreateRedactionJob, which goes through RawRequest and takes the key per call
	appBaseURL string // used to build the Account Link's return/refresh redirect targets
}

// NewStripeAPIClient builds a StripeAPIClient from a Stripe secret API key
// and the app's own base URL. Exercised directly by
// stripe_api_client_test.go's VerifyWebhookSignature tests (a pure
// computation needing no real API key), even though every other method on
// the returned client needs a real Stripe account and network access.
func NewStripeAPIClient(apiKey, appBaseURL string) *StripeAPIClient {
	return &StripeAPIClient{client: stripe.NewClient(apiKey), apiKey: apiKey, appBaseURL: appBaseURL}
}

// connectAccountCountry is the ISO country every Connect account is
// created in. Accounts v2 requires identity.country at create time --
// before the Practice ever reaches Stripe's hosted form -- where v1
// inferred it during onboarding, so a value has to be chosen here. "us"
// matches everything else already committed: the USD credit Price and the
// USD currency on every InvoiceItem below. A non-US Practice needs a
// country on the Practice itself, which nothing in the pilot asks for
// (#247).
const connectAccountCountry = "us"

// connectMerchantConfiguration is the one v2 Account configuration this
// integration uses. A v2 Account can carry `customer`, `merchant` and
// `recipient`; `merchant` is the Merchant of Record shape, which is what
// direct charges mean -- the Client's money lands in the Practice's
// balance and never passes through ours.
const connectMerchantConfiguration = "merchant"

// CreateAccount creates a Stripe Connect v2 Account tagged with
// practiceID, carrying the merchant configuration and a full Stripe
// dashboard (the v2 equivalent of v1's type=standard).
//
// defaults.responsibilities is mandatory for a merchant configuration and
// has no default: both collectors are "stripe", meaning the Practice's own
// account is billed Stripe's processing fee and absorbs a disputed charge.
// That is what v1's type=standard did implicitly, and it is what keeps
// DoulaCloud off the money-transmitter path -- there is no
// ApplicationFeeAmount anywhere in this package (docs/environment.md).
func (c *StripeAPIClient) CreateAccount(ctx context.Context, profile AccountProfile) (string, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	merchant := &stripe.V2CoreAccountCreateConfigurationMerchantParams{
		Capabilities: &stripe.V2CoreAccountCreateConfigurationMerchantCapabilitiesParams{
			// card_payments is the only capability requested by
			// name. stripe_balance.payouts is not requestable on
			// create -- stripe-go carries no param for it -- and
			// Stripe grants it alongside a merchant configuration
			// anyway: a freshly created account already reports a
			// stripe_balance.payouts status (verified in the
			// Sandbox, #247).
			CardPayments: &stripe.V2CoreAccountCreateConfigurationMerchantCapabilitiesCardPaymentsParams{
				Requested: new(true),
			},
		},
		MCC: stripe.String(DoulaMCC),
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if profile.StatementDescriptor != "" {
		// Omitted rather than sent empty when the Practice's name cannot
		// make a legal one: Stripe refuses a descriptor under five
		// characters outright, and a refused create is worse than the
		// extra field she would otherwise have filled in anyway (#442).
		merchant.StatementDescriptor = &stripe.V2CoreAccountCreateConfigurationMerchantStatementDescriptorParams{
			Descriptor: stripe.String(profile.StatementDescriptor),
		}
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	stripeProfile := &stripe.V2CoreAccountCreateDefaultsProfileParams{
		BusinessURL: stripe.String(profile.BusinessURL),
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if profile.ProductDescription != "" {
		stripeProfile.ProductDescription = stripe.String(profile.ProductDescription)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	acct, err := c.client.V2CoreAccounts.Create(ctx, &stripe.V2CoreAccountCreateParams{
		// The Practice's own name, so the Client's hosted invoice reads
		// "From <the Practice they hired>". Stripe falls back to the
		// statement descriptor when this is unset, which showed a walked
		// invoice as being from "DOULA.CLOU" (#247).
		DisplayName: stripe.String(profile.PracticeName),
		Identity: &stripe.V2CoreAccountCreateIdentityParams{
			Country: stripe.String(connectAccountCountry),
		},
		Configuration: &stripe.V2CoreAccountCreateConfigurationParams{
			Merchant: merchant,
		},
		Defaults: &stripe.V2CoreAccountCreateDefaultsParams{
			Responsibilities: &stripe.V2CoreAccountCreateDefaultsResponsibilitiesParams{
				FeesCollector:   stripe.String(string(stripe.V2CoreAccountDefaultsResponsibilitiesFeesCollectorStripe)),
				LossesCollector: stripe.String(string(stripe.V2CoreAccountDefaultsResponsibilitiesLossesCollectorStripe)),
			},
			Profile: stripeProfile,
		},
		Dashboard: stripe.String(string(stripe.V2CoreAccountDashboardFull)),
		Metadata:  map[string]string{"practice_id": profile.PracticeID},
	})
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return "", fmt.Errorf("payments: create stripe connect account: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return acct.ID, nil
}

// CreateAccountLink creates a v2 Account Link for accountID's hosted
// merchant onboarding, redirecting back to practiceID's payments settings
// screen on both completion and interruption.
func (c *StripeAPIClient) CreateAccountLink(ctx context.Context, accountID, practiceID string) (string, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	settingsURL := c.appBaseURL + "/practices/" + practiceID + "/settings/payments"
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	link, err := c.client.V2CoreAccountLinks.Create(ctx, &stripe.V2CoreAccountLinkCreateParams{
		Account: stripe.String(accountID),
		UseCase: &stripe.V2CoreAccountLinkCreateUseCaseParams{
			Type: stripe.String("account_onboarding"),
			AccountOnboarding: &stripe.V2CoreAccountLinkCreateUseCaseAccountOnboardingParams{
				Configurations: []*string{stripe.String(connectMerchantConfiguration)},
				ReturnURL:      stripe.String(settingsURL + "?connect=return"),
				RefreshURL:     stripe.String(settingsURL + "?connect=refresh"),
			},
		},
	})
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return "", fmt.Errorf("payments: create account link: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return link.URL, nil
}

// RetrieveAccount fetches accountID's current merchant capability
// statuses and outstanding requirements directly from Stripe. Both are
// `include`-gated on v2: the Account comes back without
// configuration.merchant or requirements unless they are asked for by
// name.
func (c *StripeAPIClient) RetrieveAccount(ctx context.Context, accountID string) (AccountStatus, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	acct, err := c.client.V2CoreAccounts.Retrieve(ctx, accountID, &stripe.V2CoreAccountRetrieveParams{
		Include: []*string{
			stripe.String("configuration.merchant"),
			stripe.String("requirements"),
		},
	})
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return AccountStatus{}, fmt.Errorf("payments: retrieve stripe connect account: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return accountStatusFrom(acct), nil
}

// ParseAccountEvent verifies payload as a v2 thin event notification and
// reports which account it concerns. Like VerifyWebhookSignature this is
// signature verification plus a decode with no network call, so it is
// exercised for real by stripe_api_client_test.go rather than ignored
// from coverage.
//
// stripe-go models a thin notification as a union: the typed variants
// carry a RelatedObject field, but they do not share an interface that
// exposes it (EventNotificationContainer reaches only the common header).
// Rather than type-switch over every account event Stripe might add, the
// verified bytes are decoded once more into the one field this handler
// needs.
func (c *StripeAPIClient) ParseAccountEvent(payload []byte, sigHeader, secret string) (AccountEvent, error) {
	notification, err := c.client.ParseEventNotification(payload, sigHeader, secret, stripe.WithIgnoreAPIVersionMismatch())
	if err != nil {
		return AccountEvent{}, fmt.Errorf("payments: verify account event signature: %w", err)
	}
	header := notification.GetEventNotification()

	var related struct {
		RelatedObject struct {
			ID string `json:"id"`
		} `json:"related_object"`
	}
	if err := json.Unmarshal(payload, &related); err != nil {
		// coverage:ignore reason: ParseEventNotification already decoded this same payload as JSON, so a second Unmarshal of it cannot fail
		return AccountEvent{}, fmt.Errorf("payments: decode account event related object: %w", err)
	}

	return AccountEvent{
		ID:        header.ID,
		Type:      header.Type,
		AccountID: related.RelatedObject.ID,
		Created:   header.Created,
		Livemode:  header.Livemode,
	}, nil
}

// accountStatusFrom projects a v2 Account onto the AccountStatus the rest
// of the package works in. Split out from RetrieveAccount, which cannot be
// unit-tested without a real Stripe account, so the v2-shape-to-our-shape
// mapping -- the part with actual decisions in it -- is testable on its
// own.
//
// Every level is nil-checked rather than assumed: `include` controls what
// Stripe returns, a configuration the account does not carry comes back
// null, and an un-requested capability is null inside a configuration that
// is present. A missing capability reads as CapabilityUnsupported, which
// is the same thing Stripe means by it.
func accountStatusFrom(acct *stripe.V2CoreAccount) AccountStatus {
	out := AccountStatus{
		CardPayments:    CapabilityUnsupported,
		Payouts:         CapabilityUnsupported,
		RequirementsDue: []string{},
	}

	if acct.Configuration != nil && acct.Configuration.Merchant != nil && acct.Configuration.Merchant.Capabilities != nil {
		capabilities := acct.Configuration.Merchant.Capabilities
		if capabilities.CardPayments != nil {
			out.CardPayments = CapabilityStatus(capabilities.CardPayments.Status)
		}
		if capabilities.StripeBalance != nil && capabilities.StripeBalance.Payouts != nil {
			out.Payouts = CapabilityStatus(capabilities.StripeBalance.Payouts.Status)
		}
	}

	if acct.Requirements != nil {
		for _, entry := range acct.Requirements.Entries {
			// Only entries the account holder can act on belong here.
			// Stripe also raises entries awaiting itself (a review in
			// progress) and awaiting the platform, and neither is
			// something the Owner can clear by reopening onboarding.
			if entry != nil && entry.AwaitingActionFrom == stripe.V2CoreAccountRequirementsEntryAwaitingActionFromUser {
				out.RequirementsDue = append(out.RequirementsDue, entry.Description)
			}
		}
	}

	return out
}

// CreateCustomer creates a Stripe Customer on accountID's connected
// account, tagged with the Client's name and email and nothing else -- no
// metadata, per #78's no-PHI-to-Stripe rule. The call is made with the
// Params.StripeAccount on-behalf-of header set to accountID, per #78's
// ticket body ("using the Stripe-Account association, not a separate
// OAuth token per Practice"), rather than as a platform-level call.
//
// PostInvoiceHandler reaches this only when client_stripe_customers holds
// no Customer for that (Client, connected account) yet (#780). There is
// no test_clock parameter here and there must never be one: a simulation
// run writes the mapping row itself, so the product finds a Customer and
// this is never called for that Client.
func (c *StripeAPIClient) CreateCustomer(ctx context.Context, accountID, customerEmail, customerName string) (string, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	cust, err := c.client.V1Customers.Create(ctx, &stripe.CustomerCreateParams{
		StripeAccount: stripe.String(accountID),
		Email:         stripe.String(customerEmail),
		Name:          stripe.String(customerName),
	})
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return "", fmt.Errorf("payments: create stripe customer: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return cust.ID, nil
}

// CreateInvoice creates a draft Stripe Invoice on behalf of accountID's
// connected account: a draft Invoice billing customerID via
// collection_method=send_invoice (so Stripe emails it once finalized
// rather than auto-charging a saved card), and a single InvoiceItem for
// amountCents described as description. Every call is made with the
// Params.StripeAccount on-behalf-of header set to accountID, per #78's
// ticket body, rather than as a platform-level call. Returns the draft
// Invoice's id -- FinalizeInvoice makes it payable.
//
// The Customer is the caller's to resolve (#780): it is created once per
// (Client, connected account) and reused by every later Invoice, so a
// Client's whole billing history sits under one Customer rather than one
// per bill.
func (c *StripeAPIClient) CreateInvoice(ctx context.Context, accountID, customerID, description string, amountCents int64, dueAt time.Time) (string, error) {
	onBehalfOf := stripe.Params{StripeAccount: stripe.String(accountID)}

	// DueDate, not DaysUntilDue (#768). Stripe's API rejects
	// collection_method=send_invoice without one of the two, and this used
	// to be a hardcoded days_until_due=30 that was explicitly not a
	// DoulaCloud policy. It is now the Practice's own payment terms, resolved
	// to a single instant by the caller and sent verbatim, so the date
	// Stripe prints on the Client's hosted invoice is the same date the
	// invoices row carries rather than a second one derived from Stripe's
	// clock.
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	inv, err := c.client.V1Invoices.Create(ctx, &stripe.InvoiceCreateParams{
		Params:              onBehalfOf,
		Customer:            stripe.String(customerID),
		CollectionMethod:    stripe.String(string(stripe.InvoiceCollectionMethodSendInvoice)),
		DueDate:             new(dueAt.Unix()),
		StatementDescriptor: stripe.String(description),
	})
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return "", fmt.Errorf("payments: create stripe invoice: %w", err)
	}

	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	_, err = c.client.V1InvoiceItems.Create(ctx, &stripe.InvoiceItemCreateParams{
		Params:      onBehalfOf,
		Customer:    stripe.String(customerID),
		Invoice:     stripe.String(inv.ID),
		Amount:      new(amountCents),
		Currency:    stripe.String(string(stripe.CurrencyUSD)),
		Description: stripe.String(description),
	})
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return "", fmt.Errorf("payments: create stripe invoice item: %w", err)
	}

	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return inv.ID, nil
}

// FinalizeInvoice finalizes invoiceID on accountID's connected account --
// the transition that makes it payable and triggers Stripe's hosted
// invoice email to the Customer -- and returns its hosted payment page URL
// and Stripe's own `number`, which Stripe assigns only once finalized.
func (c *StripeAPIClient) FinalizeInvoice(ctx context.Context, accountID, invoiceID string) (string, string, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	inv, err := c.client.V1Invoices.FinalizeInvoice(ctx, invoiceID, &stripe.InvoiceFinalizeInvoiceParams{
		StripeAccount: stripe.String(accountID),
	})
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return "", "", fmt.Errorf("payments: finalize stripe invoice: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return inv.HostedInvoiceURL, inv.Number, nil
}

// PayOutOfBand marks invoiceID paid on accountID's connected account with
// paid_out_of_band=true -- Stripe's own flag for money that arrived
// outside Stripe. It charges nothing and schedules Stripe's own
// invoice.paid webhook echo back at PostConnectWebhookHandler (#271).
func (c *StripeAPIClient) PayOutOfBand(ctx context.Context, accountID, invoiceID string) error {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	_, err := c.client.V1Invoices.Pay(ctx, invoiceID, &stripe.InvoicePayParams{
		StripeAccount: stripe.String(accountID),
		PaidOutOfBand: new(true),
	})
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return fmt.Errorf("payments: pay stripe invoice out of band: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return nil
}

// IssueRefundCreditNote creates a credit note against invoiceID on
// accountID's connected account, carrying amountCents either as
// refund_amount (Stripe holds the money and returns it) or as
// out_of_band_amount (Stripe never held it, and the credit note only
// records that the Practice returned it herself). See the Client
// interface for why a credit note rather than a bare Refund, and for what
// the returned reference is.
//
// Amount and the amount field are sent as the same number, with no
// lines[]: the Invoice carries a single line item
// (InvoiceLineItemDescription, unconditionally), so there is no line-level
// detail a credit note could carry that the Invoice does not already
// state. Verified accepted in the Sandbox on #1009.
func (c *StripeAPIClient) IssueRefundCreditNote(ctx context.Context, accountID, invoiceID string, amountCents int64, outOfBand bool) (string, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	note, err := c.client.V1CreditNotes.Create(ctx, refundCreditNoteParams(accountID, invoiceID, amountCents, outOfBand))
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return "", fmt.Errorf("payments: create stripe credit note: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return creditNoteReference(note), nil
}

// refundCreditNoteParams builds IssueRefundCreditNote's request. Split
// out, the way accountStatusFrom is, so the one decision in it -- which
// of the two amounts a credit note carries -- is testable without a real
// Stripe account.
func refundCreditNoteParams(accountID, invoiceID string, amountCents int64, outOfBand bool) *stripe.CreditNoteCreateParams {
	params := &stripe.CreditNoteCreateParams{
		Invoice: stripe.String(invoiceID),
		Amount:  new(amountCents),
	}
	params.StripeAccount = stripe.String(accountID)
	if outOfBand {
		params.OutOfBandAmount = new(amountCents)
	} else {
		params.RefundAmount = new(amountCents)
	}
	return params
}

// creditNoteReference adapts a created *stripe.CreditNote to
// refundReference, the one rule both sides of the echo apply.
func creditNoteReference(note *stripe.CreditNote) string {
	refundIDs := make([]string, 0, len(note.Refunds))
	for _, refund := range note.Refunds {
		if refund != nil && refund.Refund != nil {
			refundIDs = append(refundIDs, refund.Refund.ID)
		}
	}
	return refundReference(note.ID, refundIDs)
}

// refundReference picks the Stripe id that identifies a credit note's
// return of money: the first Refund object's id when the credit note
// created one, else the credit note's own id. IssueRefundCreditNote
// stores it on the Refund row it writes, and the Connect webhook computes
// it again from a credit_note.created event (handleCreditNoteCreated) --
// the same rule on the same object, which is what lets the webhook find
// that row and recognize the event as the echo of a Refund this system
// just issued, rather than record it a second time.
//
// The Refund id is preferred over the credit note's own because a card
// Refund is reported twice, once as credit_note.created and once as
// refund.created, and refund.created carries no credit note id at all
// (verified in the Sandbox, #1009's issue comment). Keying on the Refund
// id lets either event, arriving in either order, find the other's row.
// An out-of-band credit note creates no Refund object, since there was no
// Stripe-side money to return, so it always falls through to its own id.
func refundReference(creditNoteID string, refundIDs []string) string {
	for _, id := range refundIDs {
		if id != "" {
			return id
		}
	}
	return creditNoteID
}

// RetrieveInvoicePaymentReference reports the PaymentIntent id behind
// invoiceID's payment, read from the InvoicePayment list rather than the
// Invoice itself: under this SDK's API version an Invoice carries neither
// payment_intent nor charge.
func (c *StripeAPIClient) RetrieveInvoicePaymentReference(ctx context.Context, accountID, invoiceID string) (string, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	params := &stripe.InvoicePaymentListParams{Invoice: stripe.String(invoiceID)}
	params.StripeAccount = stripe.String(accountID)
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	for payment, err := range c.client.V1InvoicePayments.List(ctx, params).All(ctx) {
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		if err != nil {
			return "", fmt.Errorf("payments: list invoice payments: %w", err)
		}
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		if payment.Payment != nil && payment.Payment.PaymentIntent != nil {
			return payment.Payment.PaymentIntent.ID, nil
		}
	}
	// No payment recorded against the invoice. Not an error -- the caller
	// stores an empty reference rather than rejecting the webhook.
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return "", nil
}

// RetrieveInvoiceFailedAttempt reads invoiceID's InvoicePayment list,
// newest first, with each payment's PaymentIntent expanded. The newest
// PaymentIntent's status says whether the attempt is waiting on her
// (requires_action). After a failure Stripe detaches the PaymentIntent's
// own payment_method, so last_payment_error's copy is the one that still
// names the method.
func (c *StripeAPIClient) RetrieveInvoiceFailedAttempt(ctx context.Context, accountID, invoiceID string) (FailedAttempt, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	params := &stripe.InvoicePaymentListParams{Invoice: stripe.String(invoiceID)}
	params.StripeAccount = stripe.String(accountID)
	params.AddExpand("data.payment.payment_intent")
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	var payments []*stripe.InvoicePayment
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	for payment, err := range c.client.V1InvoicePayments.List(ctx, params).All(ctx) {
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		if err != nil {
			return FailedAttempt{}, fmt.Errorf("payments: list invoice payments: %w", err)
		}
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		payments = append(payments, payment)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return failedAttemptOf(payments), nil
}

// failedAttemptOf reads a newest-first InvoicePayment list into a
// FailedAttempt: waiting on her when the newest PaymentIntent requires
// action, and the method of the most recent payment that failed.
func failedAttemptOf(payments []*stripe.InvoicePayment) FailedAttempt {
	var out FailedAttempt
	if len(payments) > 0 && payments[0].Payment != nil && payments[0].Payment.PaymentIntent != nil {
		out.AwaitingAction = payments[0].Payment.PaymentIntent.Status == stripe.PaymentIntentStatusRequiresAction
	}
	for _, payment := range payments {
		if methodType := failedPaymentMethodType(payment); methodType != "" {
			out.PaymentMethodType = methodType
			break
		}
	}
	return out
}

// failedPaymentMethodType is the method type an InvoicePayment's
// expanded PaymentIntent last failed with, or "" when it carries none.
func failedPaymentMethodType(payment *stripe.InvoicePayment) string {
	if payment.Payment == nil || payment.Payment.PaymentIntent == nil {
		return ""
	}
	failure := payment.Payment.PaymentIntent.LastPaymentError
	if failure == nil || failure.PaymentMethod == nil {
		return ""
	}
	return string(failure.PaymentMethod.Type)
}

// RetrievePaymentIntentInvoice reads the InvoicePayment list filtered by
// paymentIntentID, with the PaymentIntent and its payment method
// expanded: the one read that names the Invoice a PaymentIntent pays
// under this SDK's API version, and says where the payment stands now.
// The reverse lookup and the four-level expand were verified against a
// paid Invoice on a Sandbox connected account (#2225).
func (c *StripeAPIClient) RetrievePaymentIntentInvoice(ctx context.Context, accountID, paymentIntentID string) (InvoicePaymentIntent, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	params := paymentIntentInvoiceParams(accountID, paymentIntentID)
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	for payment, err := range c.client.V1InvoicePayments.List(ctx, params).All(ctx) {
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		if err != nil {
			return InvoicePaymentIntent{}, fmt.Errorf("payments: list invoice payments for payment intent: %w", err)
		}
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		return invoicePaymentIntentOf(payment), nil
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return InvoicePaymentIntent{}, nil
}

// paymentIntentInvoiceParams builds RetrievePaymentIntentInvoice's list
// request, split out so its filter and expand are testable without
// Stripe.
func paymentIntentInvoiceParams(accountID, paymentIntentID string) *stripe.InvoicePaymentListParams {
	params := &stripe.InvoicePaymentListParams{
		Payment: &stripe.InvoicePaymentListPaymentParams{
			Type:          stripe.String("payment_intent"),
			PaymentIntent: stripe.String(paymentIntentID),
		},
	}
	params.StripeAccount = stripe.String(accountID)
	params.AddExpand("data.payment.payment_intent.payment_method")
	return params
}

// invoicePaymentIntentOf reads one InvoicePayment, its PaymentIntent
// expanded, into what the processing webhook needs.
func invoicePaymentIntentOf(payment *stripe.InvoicePayment) InvoicePaymentIntent {
	var out InvoicePaymentIntent
	if payment.Invoice != nil {
		out.StripeInvoiceID = payment.Invoice.ID
	}
	if payment.Payment == nil || payment.Payment.PaymentIntent == nil {
		return out
	}
	intent := payment.Payment.PaymentIntent
	out.Status = string(intent.Status)
	if intent.PaymentMethod != nil {
		out.PaymentMethodType = string(intent.PaymentMethod.Type)
	}
	return out
}

// RetrieveInvoiceClientSecret retrieves invoiceID with `confirmation_secret`
// expanded and returns its client secret -- the one thing the Payment
// Element needs to pay the Invoice (#1020). Verified against the Sandbox in
// docs/research/client-in-chrome-payment-connect-standard.md.
func (c *StripeAPIClient) RetrieveInvoiceClientSecret(ctx context.Context, accountID, invoiceID string) (string, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	params := &stripe.InvoiceRetrieveParams{}
	params.StripeAccount = stripe.String(accountID)
	params.AddExpand("confirmation_secret")
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	inv, err := c.client.V1Invoices.Retrieve(ctx, invoiceID, params)
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return "", fmt.Errorf("payments: retrieve stripe invoice confirmation secret: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if inv.ConfirmationSecret == nil || inv.ConfirmationSecret.ClientSecret == "" {
		return "", errNoClientSecret
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return inv.ConfirmationSecret.ClientSecret, nil
}

// errNoClientSecret is what a Stripe Invoice with no confirmation secret
// reads as: it is not payable through the Element.
var errNoClientSecret = errors.New("payments: stripe invoice has no confirmation secret")

// CreatePaymentIntent creates the one PaymentIntent that pays an Invoice,
// on accountID's connected account.
func (c *StripeAPIClient) CreatePaymentIntent(ctx context.Context, accountID string, amountCents int64, currency, idempotencyKey string) (PaymentIntent, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	pi, err := c.client.V1PaymentIntents.Create(ctx, paymentIntentCreateParams(accountID, amountCents, currency, idempotencyKey))
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return PaymentIntent{}, fmt.Errorf("payments: create stripe payment intent: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return paymentIntentOf(pi), nil
}

// paymentIntentCreateParams builds CreatePaymentIntent's request, split out
// so a test can hold what it sends: the connected account's header, the
// idempotency key, an amount, a currency and automatic payment methods, and
// no customer, description, receipt email, metadata, application fee,
// transfer or on-behalf-of (#3424, ADR-0076).
func paymentIntentCreateParams(accountID string, amountCents int64, currency, idempotencyKey string) *stripe.PaymentIntentCreateParams {
	params := &stripe.PaymentIntentCreateParams{
		Amount:   stripe.Int64(amountCents),
		Currency: stripe.String(currency),
		AutomaticPaymentMethods: &stripe.PaymentIntentCreateAutomaticPaymentMethodsParams{
			Enabled: stripe.Bool(true),
		},
	}
	params.StripeAccount = stripe.String(accountID)
	params.SetIdempotencyKey(idempotencyKey)
	return params
}

// RetrievePaymentIntent reads paymentIntentID on accountID's connected
// account.
func (c *StripeAPIClient) RetrievePaymentIntent(ctx context.Context, accountID, paymentIntentID string) (PaymentIntent, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	params := &stripe.PaymentIntentRetrieveParams{}
	params.StripeAccount = stripe.String(accountID)
	params.AddExpand("payment_method")
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	pi, err := c.client.V1PaymentIntents.Retrieve(ctx, paymentIntentID, params)
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return PaymentIntent{}, fmt.Errorf("payments: retrieve stripe payment intent: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return paymentIntentOf(pi), nil
}

// paymentIntentOf reads a Stripe PaymentIntent, its payment method
// expanded when it was retrieved, into the facts the pay screen and the
// processing webhook need.
func paymentIntentOf(pi *stripe.PaymentIntent) PaymentIntent {
	out := PaymentIntent{ID: pi.ID, ClientSecret: pi.ClientSecret, Status: string(pi.Status)}
	if pi.PaymentMethod != nil {
		out.PaymentMethodType = string(pi.PaymentMethod.Type)
	}
	return out
}

// DeleteCustomer deletes customerID on accountID's connected account.
// Verified against the Sandbox on #394: DELETE /v1/customers/:id with the
// Stripe-Account header works on a connected account, and answers with
// the deleted object. A Customer Stripe no longer knows is treated as
// success -- a retried erasure must not fail on work it already did.
func (c *StripeAPIClient) DeleteCustomer(ctx context.Context, accountID, customerID string) error {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	_, err := c.client.V1Customers.Delete(ctx, customerID, &stripe.CustomerDeleteParams{
		StripeAccount: stripe.String(accountID),
	})
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	var serr *stripe.Error
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if errors.As(err, &serr) && serr.HTTPStatusCode == http.StatusNotFound {
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		return nil
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		return fmt.Errorf("payments: delete stripe customer: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return nil
}

// redactionJobPath is Stripe's Privacy Redaction Jobs endpoint. It is
// reached through RawRequest rather than a typed service because
// stripe-go v86 carries no binding for it -- Redaction Jobs is in public
// preview, and preview surfaces are exactly what RawRequest exists for.
const redactionJobPath = "/v1/privacy/redaction_jobs"

// redactionJobAPIVersion is the preview API version the Redaction Jobs
// endpoint is published under. It is pinned here rather than following
// the SDK's default, because a preview endpoint is not addressable from
// a GA version.
const redactionJobAPIVersion = "2026-06-24.preview"

// CreateRedactionJob asks Stripe to redact customerID and every object
// underneath it on accountID's connected account, and returns the job's
// id. Creating a job does not redact anything by itself -- Stripe first
// validates every related object, then the job has to be run -- so this
// is the first half of the act, and the job's own webhook reports the
// rest.
//
// Known state on #394: this endpoint answers "Unrecognized request URL"
// on the DoulaCloud Stripe account today, under both /v1 and /v2 and
// under every preview Stripe-Version tried. Redaction Jobs is in public
// preview and is not enabled on the account; enabling it is a request to
// Stripe, not a code change. The call is written against the documented
// shape so that the day it is enabled nothing here changes, and until
// then it fails loudly through the outbox's dead-letter path rather than
// quietly reporting an erasure finished that is not.
func (c *StripeAPIClient) CreateRedactionJob(ctx context.Context, accountID, customerID string) (string, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	backend, err := stripe.GetRawRequestBackend(stripe.APIBackend)
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		return "", fmt.Errorf("payments: raw request backend: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	// The preview API version rides as an explicit header rather than a
	// param: a preview endpoint is not addressable from the SDK's pinned
	// GA version, and stripe.Params has no version override field.
	params := &stripe.RawParams{
		StripeAccount: stripe.String(accountID),
		Context:       ctx,
		Headers:       http.Header{"Stripe-Version": []string{redactionJobAPIVersion}},
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	body := "objects[customers][]=" + url.QueryEscape(customerID)
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	resp, err := backend.RawRequest(http.MethodPost, redactionJobPath, c.apiKey, body, params)
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		return "", fmt.Errorf("payments: create stripe redaction job: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	var job struct {
		ID string `json:"id"`
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err := json.Unmarshal(resp.RawJSON, &job); err != nil {
		// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
		return "", fmt.Errorf("payments: decode stripe redaction job: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return job.ID, nil
}

// VerifyWebhookSignature verifies payload against Stripe's HMAC-SHA256
// Stripe-Signature scheme -- a pure computation with no network call
// (mirrors billing's direct use of stripe.ConstructEvent), so unlike this
// package's other methods it is exercised for real by
// stripe_api_client_test.go rather than ignored from coverage.
func (c *StripeAPIClient) VerifyWebhookSignature(payload []byte, sigHeader, secret string) (WebhookEvent, error) {
	event, err := stripe.ConstructEvent(payload, sigHeader, secret, stripe.WithIgnoreAPIVersionMismatch())
	if err != nil {
		return WebhookEvent{}, fmt.Errorf("payments: verify webhook signature: %w", err)
	}
	out := WebhookEvent{ID: event.ID, Type: string(event.Type), Account: event.Account, Livemode: event.Livemode}
	if event.Data != nil {
		out.Data = event.Data.Raw
	}
	return out, nil
}
