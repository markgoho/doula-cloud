// Package clearinghouse is the port between DoulaCloud and the claims
// clearinghouse that carries a Practice's eligibility checks, enrollments
// and Claims (spec #3461, #3464): one Client interface, a real adapter for
// Stedi, an in-memory Fake that scripts answers and logs every call, and the
// verified webhook intake.
//
// Every operation takes and returns DoulaCloud's own types. DoulaCloud
// never builds, sends, reads or parses raw X12 (#3379): the port exposes no
// operation that does, and the guard in no_raw_x12_test.go fails the build
// if one appears anywhere in the API. Nothing in the port is a Stedi
// concept, so a second adapter (Claim.MD, the named fallback) implements it
// without the callers changing.
package clearinghouse

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
)

// Client is every call DoulaCloud makes of a clearinghouse.
type Client interface {
	// CheckEligibility asks the payer whether a subscriber is covered. It is
	// synchronous because a person is waiting; a payer outage or timeout is an
	// *Error the caller reports, never retried silently. A payer's refusal
	// (member not found, name mismatch) is a result with Rejections, not an
	// error.
	CheckEligibility(ctx context.Context, req EligibilityRequest) (EligibilityResult, error)
	// FindProvider answers the provider record the clearinghouse holds for an
	// NPI and tax id, or one with no ID when it holds none. The clearinghouse
	// keeps one record for each pair, shared by everyone who bills under it.
	// PracticeID says which Practice registered it, and a caller must refuse a
	// record another Practice did.
	FindProvider(ctx context.Context, q ProviderQuery) (RegisteredProvider, error)
	// RegisterProvider registers a provider as the Practice's own. It is
	// Refused when the NPI and tax id are already registered.
	RegisterProvider(ctx context.Context, req ProviderRegistration) (RegisteredProvider, error)
	// CreateEnrollment drafts a Payer enrollment, which nobody works until
	// SubmitEnrollment. The clearinghouse has no idempotency key for it and
	// does not say how soon a new one can be listed, so a caller commits the
	// returned Enrollment.ID before it submits: a draft whose id is lost is
	// never sent to the payer.
	CreateEnrollment(ctx context.Context, req EnrollmentRequest) (Enrollment, error)
	// SubmitEnrollment sends a drafted enrollment to be worked. It is Refused
	// once the enrollment is no longer a draft, so a repeat never files twice.
	SubmitEnrollment(ctx context.Context, req EnrollmentSubmission) (Enrollment, error)
	// RetrieveEnrollment reads an enrollment's current status, tasks and
	// documents. Webhook events are thin, so a handler calls it to learn
	// what changed.
	RetrieveEnrollment(ctx context.Context, enrollmentID string) (Enrollment, error)
	// CompleteEnrollmentTask gives an enrollment task a value for every field
	// it has, and closes it. A task with no field is closed as it is.
	CompleteEnrollmentTask(ctx context.Context, task TaskCompletion) (TaskReceipt, error)
	// DownloadEnrollmentDocument reads a PDF the clearinghouse holds, such as
	// the form a task asks for.
	DownloadEnrollmentDocument(ctx context.Context, documentID string) ([]byte, error)
	// SubmitClaim files one professional claim. req.IdempotencyKey makes a
	// retry safe: a repeat with the same key never files twice. A claim the
	// clearinghouse's own edits refuse comes back as a receipt with
	// Accepted false and Problems, not as an error, and is not retried. An
	// *Error is a transport failure; only a Retryable one is worth retrying.
	SubmitClaim(ctx context.Context, req ClaimSubmission) (SubmissionReceipt, error)
	// CheckClaimStatus asks the payer where a filed claim stands.
	CheckClaimStatus(ctx context.Context, req ClaimStatusRequest) (ClaimStatusResult, error)
	// RetrieveClaimAcknowledgment reads the payer's acceptance or rejection
	// of each filed claim a report names, by the transaction id a webhook
	// event carried. A payer can answer several claims in one report.
	RetrieveClaimAcknowledgment(ctx context.Context, transactionID string) ([]ClaimAcknowledgment, error)
	// RetrieveRemittance reads what the payer paid, by the transaction id a
	// webhook event carried.
	RetrieveRemittance(ctx context.Context, transactionID string) (Remittance, error)
	// VerifyWebhook checks that header and body came from the clearinghouse,
	// signed with secret and not older than WebhookTolerance at now, and
	// returns the event in DoulaCloud's terms. It takes the whole header and
	// body so an adapter with another signing scheme needs no other change.
	VerifyWebhook(header http.Header, body []byte, secret string, now time.Time) (Event, error)
}

// ErrorKind says what to do about a failed call.
type ErrorKind string

// The kinds of failure a call can have.
const (
	// Unavailable: the clearinghouse or the payer could not be reached or
	// answered with a server error. Retryable.
	Unavailable ErrorKind = "unavailable"
	// Timeout: no answer in time. Retryable for a claim submission (the
	// Idempotency-Key makes it safe) and reported, never retried, for an
	// eligibility check.
	Timeout ErrorKind = "timeout"
	// InFlight: the same Idempotency-Key is still being processed. Retry
	// later.
	InFlight ErrorKind = "in_flight"
	// Refused: the request itself is wrong or unauthorized. Never retried.
	Refused ErrorKind = "refused"
	// NotConfigured: no credentials are configured here. Never retried.
	NotConfigured ErrorKind = "not_configured"
)

// Error is a failed call to the clearinghouse.
type Error struct {
	Kind    ErrorKind
	Status  int
	Message string
	cause   error
}

// Unwrap is what the call failed with when no answer came. Its text can hold a
// URL, so Error leaves it out.
func (e *Error) Unwrap() error { return e.cause }

func (e *Error) Error() string {
	if e.Status != 0 {
		return fmt.Sprintf("clearinghouse: %s (HTTP %d): %s", e.Kind, e.Status, e.Message)
	}
	return fmt.Sprintf("clearinghouse: %s: %s", e.Kind, e.Message)
}

// Retryable reports whether the same call may succeed if made again later.
func (e *Error) Retryable() bool {
	return e.Kind == Unavailable || e.Kind == Timeout || e.Kind == InFlight
}

// IsRetryable reports whether err is a clearinghouse failure worth retrying.
func IsRetryable(err error) bool {
	var e *Error
	return errors.As(err, &e) && e.Retryable()
}

// Date is a calendar date, "2006-01-02".
type Date string

// Person is a name as a payer spells it.
type Person struct {
	FirstName string
	LastName  string
}

// Address is a mailing address.
type Address struct {
	Line1      string
	Line2      string
	City       string
	State      string
	PostalCode string
}

// EligibilityRequest is one eligibility check.
type EligibilityRequest struct {
	PayerID     string
	ProviderNPI string
	MemberID    string
	Name        Person
	DateOfBirth Date
	// ServiceTypeCode is the benefit asked about; empty means general
	// health benefit coverage.
	ServiceTypeCode string
	// DateOfService is the date coverage is asked for; empty means today.
	DateOfService Date
}

// Plan is one plan a payer says the subscriber has.
type Plan struct {
	// Name is the plan's or program's name as the payer gives it.
	Name string
	// PayerName is the payer that answered for the plan.
	PayerName string
	// Active is true when the plan reports active coverage.
	Active bool
	// From and Through bound the coverage the payer reports, when it does.
	From    Date
	Through Date
}

// Rejection is a payer's refusal to answer, in plain fields.
type Rejection struct {
	Code        string
	Description string
	// Followup is what the payer says to do next, when it says.
	Followup string
}

// EligibilityResult is what a payer said.
type EligibilityResult struct {
	Plans      []Plan
	Rejections []Rejection
	// Name and DateOfBirth are the payer's own spelling of the subscriber.
	Name        Person
	DateOfBirth Date
	// Raw is the response as received, kept and never shown.
	Raw []byte
}

// EnrollmentStatus is where a Payer enrollment stands at the clearinghouse.
type EnrollmentStatus string

// The statuses an enrollment moves through.
const (
	EnrollmentDraft               EnrollmentStatus = "draft"
	EnrollmentClearinghouseAction EnrollmentStatus = "clearinghouse_action_required"
	EnrollmentProviderAction      EnrollmentStatus = "provider_action_required"
	EnrollmentProvisioning        EnrollmentStatus = "provisioning"
	EnrollmentLive                EnrollmentStatus = "live"
	EnrollmentRejected            EnrollmentStatus = "rejected"
	EnrollmentCanceled            EnrollmentStatus = "canceled"
)

// The transaction kinds a Payer enrollment covers.
const (
	TransactionEligibility = "eligibility"
	TransactionClaimStatus = "claim_status"
	TransactionClaims      = "claims"
	TransactionRemittance  = "remittance"
)

// Who a task waits on.
const (
	TaskForProvider      = "provider"
	TaskForClearinghouse = "clearinghouse"
)

// What a task field asks for.
const (
	FieldText     = "text"
	FieldDocument = "document"
	// FieldUnknown is a kind of field DoulaCloud has no way to fill.
	FieldUnknown = "unknown"
)

// Provider is the billing provider an enrollment or a claim is for.
type Provider struct {
	Name string
	// Person is the provider's full name, first name first, when the NPI is a
	// person's own. A claim then names the person and not Name. Empty for a
	// group.
	Person  string
	NPI     string
	TaxID   string
	Contact Contact
}

// Contact is who the clearinghouse and payer write to about an enrollment.
type Contact struct {
	FirstName string
	LastName  string
	Email     string
	Phone     string
	Address   Address
}

// ProviderQuery is the NPI and tax id a provider is registered under.
type ProviderQuery struct {
	NPI   string
	TaxID string
}

// ProviderRegistration registers Provider for one Practice.
type ProviderRegistration struct {
	PracticeID string
	Provider   Provider
}

// RegisteredProvider is a provider record at the clearinghouse. PracticeID is
// empty when DoulaCloud did not register it.
type RegisteredProvider struct {
	ID         string
	PracticeID string
}

// EnrollmentRequest is one Payer enrollment.
type EnrollmentRequest struct {
	ProviderID string
	// Contact is who the payer writes to about the enrollment.
	Contact Contact
	PayerID string
	// Transactions are the Transaction* kinds to enroll for.
	Transactions []string
	// UserEmail is the person the clearinghouse treats as the requester.
	UserEmail string
}

// EnrollmentSubmission sends the drafted enrollment. Request replaces what the
// draft held.
type EnrollmentSubmission struct {
	EnrollmentID string
	Request      EnrollmentRequest
}

// TaskField is one thing a task asks the provider to give.
type TaskField struct {
	// Key is what the clearinghouse calls the field, and what its value is
	// sent under.
	Key         string
	Type        string
	Label       string
	Description string
}

// TaskLink is one link a task carries, under the clearinghouse's own label. It
// has a URL anyone can open, or the DocumentID of a document the clearinghouse
// holds, for DownloadEnrollmentDocument.
type TaskLink struct {
	Label      string
	URL        string
	DocumentID string
}

// EnrollmentTask is a step on an enrollment someone must take.
type EnrollmentTask struct {
	ID               string
	ResponsibleParty string
	Complete         bool
	Instructions     string
	Fields           []TaskField
	// Links are every link the task carries, in the clearinghouse's order.
	Links             []TaskLink
	RequestedDocument string
}

// Enrollment is a Payer enrollment as the clearinghouse reports it.
type Enrollment struct {
	ID           string
	ProviderID   string
	PayerID      string
	Status       EnrollmentStatus
	Transactions []string
	// Note is the clearinghouse's explanation, notably of a rejection.
	Note  string
	Tasks []EnrollmentTask
}

// TaskValue is the answer to one text field of a task.
type TaskValue struct {
	Key  string
	Text string
}

// TaskDocument is the PDF for a task's document field.
type TaskDocument struct {
	Key  string
	Name string
	PDF  []byte
}

// TaskCompletion is everything one enrollment task asked for. Document is nil
// when the task has no document field.
type TaskCompletion struct {
	EnrollmentID string
	TaskID       string
	Values       []TaskValue
	Document     *TaskDocument
}

// TaskReceipt acknowledges a completed task. DocumentID is empty when no
// document was sent.
type TaskReceipt struct {
	DocumentID string
}

// ClaimLine is one service on a claim.
type ClaimLine struct {
	// ControlNumber is unique within the claim and comes back on the
	// remittance, which is how a payment is matched line by line.
	ControlNumber  string
	ProcedureCode  string
	Modifiers      []string
	Units          int
	ChargeCents    int64
	ServiceDate    Date
	PlaceOfService string
	// RenderingNPI is empty when the billing provider gave the service.
	RenderingNPI string
	// RenderingName is the rendering provider's full name, first name first;
	// the clearinghouse refuses a line that names an NPI and no person.
	RenderingName string
	// Diagnoses are ICD-10 codes as written, with the decimal point.
	Diagnoses []string
}

// Resubmission marks a claim as a correction or a void of one already filed.
type Resubmission struct {
	// Void cancels the original; false replaces it.
	Void bool
	// PayerClaimNumber is the payer's own number for the claim being
	// corrected or voided.
	PayerClaimNumber string
}

// The kinds of coverage a claim is filed under.
const (
	InsuranceMedicaid = "medicaid"
	InsuranceOther    = "other"
)

// ClaimSubmission is one professional claim.
type ClaimSubmission struct {
	// InsuranceType is an Insurance* kind; empty means InsuranceOther.
	InsuranceType string
	// PatientControlNumber is at most 17 characters and unique per claim
	// version; responses come back keyed by it.
	PatientControlNumber string
	IdempotencyKey       string
	PayerID              string
	PayerName            string
	BillingProvider      Provider
	Taxonomy             string
	BillingAddress       Address
	MemberID             string
	Subscriber           Person
	DateOfBirth          Date
	Gender               string
	SubscriberAddress    Address
	Diagnoses            []string
	Lines                []ClaimLine
	TotalChargeCents     int64
	Resubmission         *Resubmission
	// DelayReasonCode is the HIPAA code for why a claim is past the payer's
	// filing limit, as the Practice stated it, empty on a claim sent in time.
	DelayReasonCode string
}

// SubmissionReceipt is what the clearinghouse said to a submitted claim.
type SubmissionReceipt struct {
	// Accepted is false when the clearinghouse's own edits refused the claim
	// before it reached the payer.
	Accepted bool
	// ClaimID and SubmissionID are the clearinghouse's references.
	ClaimID      string
	SubmissionID string
	// Problems say why a claim was not accepted, in the clearinghouse's words.
	Problems []string
}

// ClaimStatusRequest asks a payer where a claim stands.
type ClaimStatusRequest struct {
	PayerID     string
	ProviderNPI string
	ProviderOrg string
	// ProviderPerson is the billing provider's full name when the NPI is a
	// person's own, sent in place of ProviderOrg.
	ProviderPerson string
	MemberID       string
	Name           Person
	DateOfBirth    Date
	Gender         string
	From           Date
	Through        Date
}

// ClaimStatus is one claim's standing at the payer.
type ClaimStatus struct {
	PatientControlNumber string
	CategoryCode         string
	StatusCode           string
	Category             string
	Status               string
	EffectiveDate        Date
	PaidCents            int64
	CheckNumber          string
}

// ClaimStatusResult is the answer to a status check.
type ClaimStatusResult struct {
	Claims []ClaimStatus
	Raw    []byte
}

// StatusMessage is one reason a payer gives, with the codes it comes from.
type StatusMessage struct {
	CategoryCode string
	StatusCode   string
	Message      string
}

// ClaimAcknowledgment is a payer's acceptance or rejection of a filed claim.
type ClaimAcknowledgment struct {
	PatientControlNumber string
	// FromClearinghouse is true for one a clearinghouse on the way sent about
	// its own receipt of the claim, before the payer answered.
	FromClearinghouse bool
	// PayerClaimNumber is the payer's own number for the claim, needed to
	// correct or void it.
	PayerClaimNumber string
	Statuses         []StatusMessage
	// Raw is the report as received, and only when it names this claim alone.
	Raw []byte
}

// Rejected reports whether the payer refused the claim before adjudicating
// it: a status category the payer uses to return a claim unprocessed, for
// missing or invalid information, or for an error. Everything else
// (received, accepted, finalized, pending) is the payer holding the claim.
func (a ClaimAcknowledgment) Rejected() bool {
	return slices.ContainsFunc(a.Statuses, StatusMessage.Refused)
}

// Refused reports whether this one status turns the claim away.
func (s StatusMessage) Refused() bool {
	switch s.CategoryCode {
	case "A3", "A4", "A6", "A7", "A8":
		return true
	}
	return strings.HasPrefix(s.CategoryCode, "E")
}

// Adjustment is one reduction the payer made, in the payer's codes.
// Description is the payer's own wording for it, when the response carries
// any.
type Adjustment struct {
	GroupCode   string
	ReasonCode  string
	AmountCents int64
	Description string
}

// RemittedLine is what the payer paid on one line. RemarkCodes are the
// payer's remittance advice remark codes for the line. AllowedCents is what the
// payer says its rate allows, nil where it does not say.
type RemittedLine struct {
	ControlNumber string
	PaidCents     int64
	AllowedCents  *int64
	Adjustments   []Adjustment
	RemarkCodes   []string
}

// RemittedClaim is what the payer paid on one claim.
type RemittedClaim struct {
	PatientControlNumber string
	PayerClaimNumber     string
	StatusCode           string
	PaidCents            int64
	Adjustments          []Adjustment
	RemarkCodes          []string
	Lines                []RemittedLine
}

// Remittance is one payment and what it paid for. TraceNumber groups the
// deposit, so a repeat is a duplicate.
type Remittance struct {
	TraceNumber string
	PayerName   string
	PaidOn      Date
	Claims      []RemittedClaim
	Raw         []byte
}
