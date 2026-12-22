package clearinghouse

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// Mode is the account the clearinghouse key belongs to. The zero value means
// no key is configured.
type Mode string

// The two accounts a key can belong to. Test sees synthetic data only; real
// data waits for DoulaCloud's signed agreement with the clearinghouse and its
// production key (spec #3461).
const (
	Test       Mode = "test"
	Production Mode = "production"
)

// Matches reports whether an event stamped with env belongs to m. With no key
// configured, or an event that says nothing, nothing can be checked.
func (m Mode) Matches(env Mode) bool {
	return m == "" || env == "" || m == env
}

// The variables Load reads.
const (
	APIKeyVar        = "STEDI_API_KEY" //nolint:gosec // a variable name, not a credential
	ModeVar          = "STEDI_MODE"
	WebhookSecretVar = "STEDI_WEBHOOK_SECRET" //nolint:gosec // a variable name, not a credential
	cloudRunVar      = "K_SERVICE"
)

// Config is the clearinghouse's credentials and account, read from the
// environment and nothing else: no credential is in the code or the image.
type Config struct {
	APIKey        string
	Mode          Mode
	WebhookSecret string
	OnCloudRun    bool
}

// Load reads Config from getenv. It refuses a key with no STEDI_MODE, an
// invalid STEDI_MODE, and a production key anywhere but Cloud Run, so a
// laptop never talks to the real account. No key is not an error: locally it
// means the fake, and on Cloud Run it means every call fails as not
// configured until the secret is bound.
func Load(getenv func(string) string) (Config, error) {
	cfg := Config{
		APIKey:        strings.TrimSpace(getenv(APIKeyVar)),
		WebhookSecret: strings.TrimSpace(getenv(WebhookSecretVar)),
		OnCloudRun:    getenv(cloudRunVar) != "",
	}
	declared := Mode(strings.TrimSpace(getenv(ModeVar)))
	if declared != "" && declared != Test && declared != Production {
		return Config{}, fmt.Errorf("%s must be %q or %q", ModeVar, Test, Production)
	}
	if cfg.APIKey == "" {
		return cfg, nil
	}
	if declared == "" {
		return Config{}, fmt.Errorf("%s is set, so %s must say %q or %q", APIKeyVar, ModeVar, Test, Production)
	}
	if declared == Production && !cfg.OnCloudRun {
		return Config{}, fmt.Errorf("%s=%s is refused outside Cloud Run, so a laptop never reaches the real account", ModeVar, Production)
	}
	cfg.Mode = declared
	return cfg, nil
}

// NewClient returns the Stedi adapter when a key is configured, the Fake
// locally with none, and a client that fails every call as not configured on
// Cloud Run with none, so a missing secret binding never boots the service
// into a fake that accepts anything.
func NewClient(cfg Config, httpClient *http.Client) Client {
	switch {
	case cfg.APIKey != "":
		return NewStedi(cfg.APIKey, httpClient)
	case cfg.OnCloudRun:
		return Unconfigured{}
	default:
		return NewFake()
	}
}

// Unconfigured is the Client for a deployment with no key. Every call is a
// NotConfigured *Error; a webhook is refused for want of a secret.
type Unconfigured struct{}

var errNotConfigured = &Error{Kind: NotConfigured, Message: "no clearinghouse key is configured"}

// CheckEligibility fails as not configured.
func (Unconfigured) CheckEligibility(context.Context, EligibilityRequest) (EligibilityResult, error) {
	return EligibilityResult{}, errNotConfigured
}

// FindProvider fails as not configured.
func (Unconfigured) FindProvider(context.Context, ProviderQuery) (RegisteredProvider, error) {
	return RegisteredProvider{}, errNotConfigured
}

// RegisterProvider fails as not configured.
func (Unconfigured) RegisterProvider(context.Context, ProviderRegistration) (RegisteredProvider, error) {
	return RegisteredProvider{}, errNotConfigured
}

// CreateEnrollment fails as not configured.
func (Unconfigured) CreateEnrollment(context.Context, EnrollmentRequest) (Enrollment, error) {
	return Enrollment{}, errNotConfigured
}

// SubmitEnrollment fails as not configured.
func (Unconfigured) SubmitEnrollment(context.Context, EnrollmentSubmission) (Enrollment, error) {
	return Enrollment{}, errNotConfigured
}

// RetrieveEnrollment fails as not configured.
func (Unconfigured) RetrieveEnrollment(context.Context, string) (Enrollment, error) {
	return Enrollment{}, errNotConfigured
}

// CompleteEnrollmentTask fails as not configured.
func (Unconfigured) CompleteEnrollmentTask(context.Context, TaskCompletion) (TaskReceipt, error) {
	return TaskReceipt{}, errNotConfigured
}

// DownloadEnrollmentDocument fails as not configured.
func (Unconfigured) DownloadEnrollmentDocument(context.Context, string) ([]byte, error) {
	return nil, errNotConfigured
}

// SubmitClaim fails as not configured.
func (Unconfigured) SubmitClaim(context.Context, ClaimSubmission) (SubmissionReceipt, error) {
	return SubmissionReceipt{}, errNotConfigured
}

// CheckClaimStatus fails as not configured.
func (Unconfigured) CheckClaimStatus(context.Context, ClaimStatusRequest) (ClaimStatusResult, error) {
	return ClaimStatusResult{}, errNotConfigured
}

// RetrieveClaimAcknowledgment fails as not configured.
func (Unconfigured) RetrieveClaimAcknowledgment(context.Context, string) (ClaimAcknowledgment, error) {
	return ClaimAcknowledgment{}, errNotConfigured
}

// RetrieveRemittance fails as not configured.
func (Unconfigured) RetrieveRemittance(context.Context, string) (Remittance, error) {
	return Remittance{}, errNotConfigured
}

// VerifyWebhook verifies as the real client does, so a configured secret is
// the only way a delivery passes.
func (Unconfigured) VerifyWebhook(header http.Header, body []byte, secret string, now time.Time) (Event, error) {
	return VerifyEvent(header, body, secret, now)
}
