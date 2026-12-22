package payments

import (
	"context"
	"encoding/json/v2"
	"fmt"

	"github.com/stripe/stripe-go/v86"

	"doula-cloud/api/internal/stripeapi"
)

// StripeAPIClient is the production Client, backed by the real Stripe API
// via stripe-go -- the same bucket/pusher-vs-client shape as
// billing.StripeAPIClient.
type StripeAPIClient struct {
	client     *stripe.Client
	appBaseURL string // used to build the Account Link's return/refresh redirect targets
}

// NewStripeAPIClient builds a StripeAPIClient from a Stripe secret API key
// and the app's own base URL. Exercised directly by
// stripe_api_client_test.go's VerifyWebhookSignature tests (a pure
// computation needing no real API key), even though every other method on
// the returned client needs a real Stripe account and network access.
func NewStripeAPIClient(apiKey, appBaseURL string) *StripeAPIClient {
	return &StripeAPIClient{client: stripeapi.NewClient(apiKey), appBaseURL: appBaseURL}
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

// connectMerchantCapabilities is what every connected account requests at
// creation: card_payments, and ach_debit_payments (v1's
// us_bank_account_ach_payments) so the Payment Element can offer Bank.
// stripe_balance.payouts is not requestable on create -- stripe-go carries
// no param for it -- and Stripe grants it alongside a merchant
// configuration anyway (#247).
func connectMerchantCapabilities() *stripe.V2CoreAccountCreateConfigurationMerchantCapabilitiesParams {
	return &stripe.V2CoreAccountCreateConfigurationMerchantCapabilitiesParams{
		CardPayments: &stripe.V2CoreAccountCreateConfigurationMerchantCapabilitiesCardPaymentsParams{
			Requested: new(true),
		},
		ACHDebitPayments: &stripe.V2CoreAccountCreateConfigurationMerchantCapabilitiesACHDebitPaymentsParams{
			Requested: new(true),
		},
	}
}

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
		Capabilities: connectMerchantCapabilities(),
		MCC:          stripe.String(DoulaMCC),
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
		// The Practice's own name, so the Client's payment reads as the
		// Practice she hired. Stripe falls back to the statement descriptor
		// when this is unset, which showed a walked payment as being to
		// "DOULA.CLOU" (#247).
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

// CreateRefund returns amountCents of paymentIntentID on accountID's
// connected account and reports the Refund's id.
func (c *StripeAPIClient) CreateRefund(ctx context.Context, accountID, paymentIntentID string, amountCents int64, idempotencyKey string) (string, error) {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	refund, err := c.client.V1Refunds.Create(ctx, refundCreateParams(accountID, paymentIntentID, amountCents, idempotencyKey))
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return "", fmt.Errorf("payments: create stripe refund: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return refund.ID, nil
}

// refundCreateParams builds CreateRefund's request, split out so a test can
// hold what it sends: the connected account's header, the idempotency key,
// the PaymentIntent and the amount, and no metadata, reason or description
// (#3425, ADR-0076).
func refundCreateParams(accountID, paymentIntentID string, amountCents int64, idempotencyKey string) *stripe.RefundCreateParams {
	params := &stripe.RefundCreateParams{
		PaymentIntent: stripe.String(paymentIntentID),
		Amount:        new(amountCents),
	}
	params.StripeAccount = stripe.String(accountID)
	params.SetIdempotencyKey(idempotencyKey)
	return params
}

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
// idempotency key, an amount, a currency and the payment method types card
// and us_bank_account, and no customer, description, receipt email, metadata, application fee,
// transfer or on-behalf-of (#3424, ADR-0076).
func paymentIntentCreateParams(accountID string, amountCents int64, currency, idempotencyKey string) *stripe.PaymentIntentCreateParams {
	params := &stripe.PaymentIntentCreateParams{
		Amount:             new(amountCents),
		Currency:           stripe.String(currency),
		PaymentMethodTypes: stripe.StringSlice([]string{"card", "us_bank_account"}),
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

// CancelPaymentIntent cancels paymentIntentID on accountID's connected
// account.
func (c *StripeAPIClient) CancelPaymentIntent(ctx context.Context, accountID, paymentIntentID string) error {
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	_, err := c.client.V1PaymentIntents.Cancel(ctx, paymentIntentID, paymentIntentCancelParams(accountID))
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	if err != nil {
		return fmt.Errorf("payments: cancel stripe payment intent: %w", err)
	}
	// coverage:ignore reason: requires a real Stripe API key and network access, not exercised by unit tests
	return nil
}

// paymentIntentCancelParams builds CancelPaymentIntent's request, split out
// so a test can hold what it sends: the connected account's header and
// nothing else (#3426, ADR-0076).
func paymentIntentCancelParams(accountID string) *stripe.PaymentIntentCancelParams {
	params := &stripe.PaymentIntentCancelParams{}
	params.StripeAccount = stripe.String(accountID)
	return params
}

// paymentIntentOf reads a Stripe PaymentIntent, its payment method
// expanded when it was retrieved, into the facts the pay screen and the
// processing webhook need.
func paymentIntentOf(pi *stripe.PaymentIntent) PaymentIntent {
	out := PaymentIntent{ID: pi.ID, ClientSecret: pi.ClientSecret, Status: PaymentIntentStatus(pi.Status)}
	if pi.PaymentMethod != nil {
		out.PaymentMethodType = string(pi.PaymentMethod.Type)
	}
	return out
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
