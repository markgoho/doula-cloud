package clearinghouse

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"
)

// The Client methods, as FakeCall.Method and Script name them.
const (
	MethodCheckEligibility            = "CheckEligibility"
	MethodFindProvider                = "FindProvider"
	MethodRegisterProvider            = "RegisterProvider"
	MethodCreateEnrollment            = "CreateEnrollment"
	MethodSubmitEnrollment            = "SubmitEnrollment"
	MethodRetrieveEnrollment          = "RetrieveEnrollment"
	MethodCompleteEnrollmentTask      = "CompleteEnrollmentTask"
	MethodDownloadEnrollmentDocument  = "DownloadEnrollmentDocument"
	MethodSubmitClaim                 = "SubmitClaim"
	MethodCheckClaimStatus            = "CheckClaimStatus"
	MethodRetrieveClaimAcknowledgment = "RetrieveClaimAcknowledgment"
	MethodRetrieveRemittance          = "RetrieveRemittance"
)

// FakeCall is one call to the Fake, in the order it was made: the method's
// name and the argument the caller passed.
type FakeCall struct {
	Method string
	Arg    any
}

type scripted struct {
	value any
	err   error
}

// Fake is an in-memory Client. It answers each call from what a test scripted
// for that method, in order, and from a plain default when nothing is
// scripted, and it records every call. The local stack and every test that
// reaches a clearinghouse use it; nothing real is ever called from CI.
type Fake struct {
	mu          sync.Mutex
	nextID      int
	calls       []FakeCall
	queues      map[string][]scripted
	enrollments map[string]Enrollment
	providers   map[ProviderQuery]RegisteredProvider
}

// NewFake returns a Fake with nothing scripted and no calls recorded.
func NewFake() *Fake {
	return &Fake{queues: map[string][]scripted{}, enrollments: map[string]Enrollment{}, providers: map[ProviderQuery]RegisteredProvider{}}
}

// Script queues the answer for the next unanswered call to method: a value of
// the method's result type, or an error (value then ignored). Answers are
// used in the order queued.
func Script[T any](f *Fake, method string, value T, err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.queues[method] = append(f.queues[method], scripted{value: value, err: err})
}

// Fail queues an error for the next call to method.
func (f *Fake) Fail(method string, err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.queues[method] = append(f.queues[method], scripted{err: err})
}

// CallLog returns a copy of every call made so far, in order.
func (f *Fake) CallLog() []FakeCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]FakeCall(nil), f.calls...)
}

// Calls returns every recorded call to method, in order.
func (f *Fake) Calls(method string) []FakeCall {
	var out []FakeCall
	for _, c := range f.CallLog() {
		if c.Method == method {
			out = append(out, c)
		}
	}
	return out
}

// take records the call and pops what was scripted for it, if anything. The
// caller holds f.mu.
func (f *Fake) take(method string, arg any) (scripted, bool) {
	f.calls = append(f.calls, FakeCall{Method: method, Arg: arg})
	queue := f.queues[method]
	if len(queue) == 0 {
		return scripted{}, false
	}
	f.queues[method] = queue[1:]
	return queue[0], true
}

func answer[T any](f *Fake, method string, arg any, fallback func() T) (T, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	s, ok := f.take(method, arg)
	if !ok {
		return fallback(), nil
	}
	if s.err != nil {
		var zero T
		return zero, s.err
	}
	v, isType := s.value.(T)
	if !isType {
		var zero T
		return zero, fmt.Errorf("clearinghouse fake: %s was scripted with a %T", method, s.value)
	}
	return v, nil
}

func (f *Fake) id(prefix string) string {
	f.nextID++
	return fmt.Sprintf("%s_fake_%d", prefix, f.nextID)
}

// CheckEligibility answers with one active plan for the subscriber, spelled as
// asked, unless a test scripted otherwise.
func (f *Fake) CheckEligibility(_ context.Context, req EligibilityRequest) (EligibilityResult, error) {
	return answer(f, MethodCheckEligibility, req, func() EligibilityResult {
		return EligibilityResult{
			Plans:       []Plan{{Name: "Fake plan", PayerName: "Fake payer", Active: true}},
			Name:        req.Name,
			DateOfBirth: req.DateOfBirth,
			Raw:         []byte(`{"fake":true}`),
		}
	})
}

// FindProvider answers with what RegisterProvider recorded for the NPI and tax
// id, unless a test scripted otherwise.
func (f *Fake) FindProvider(_ context.Context, q ProviderQuery) (RegisteredProvider, error) {
	return answer(f, MethodFindProvider, q, func() RegisteredProvider { return f.providers[q] })
}

// RegisterProvider records the provider, and refuses an NPI and tax id already
// recorded, unless a test scripted otherwise.
func (f *Fake) RegisterProvider(_ context.Context, req ProviderRegistration) (RegisteredProvider, error) {
	q := ProviderQuery{NPI: req.Provider.NPI, TaxID: req.Provider.TaxID}
	taken := false
	p, err := answer(f, MethodRegisterProvider, req, func() RegisteredProvider {
		if _, taken = f.providers[q]; taken {
			return RegisteredProvider{}
		}
		f.providers[q] = RegisteredProvider{ID: f.id("prv"), PracticeID: req.PracticeID}
		return f.providers[q]
	})
	if taken {
		return RegisteredProvider{}, &Error{Kind: Refused, Message: "the NPI and tax id are already registered"}
	}
	return p, err
}

// CreateEnrollment records a new draft, unless a test scripted otherwise.
func (f *Fake) CreateEnrollment(_ context.Context, req EnrollmentRequest) (Enrollment, error) {
	e, err := answer(f, MethodCreateEnrollment, req, func() Enrollment {
		return Enrollment{
			ID: f.id("enr"), ProviderID: req.ProviderID, PayerID: req.PayerID,
			Status: EnrollmentDraft, Transactions: req.Transactions,
		}
	})
	return f.keep(e, err)
}

// SubmitEnrollment moves a draft to the status the clearinghouse works one in
// and refuses anything else, unless a test scripted otherwise.
func (f *Fake) SubmitEnrollment(_ context.Context, req EnrollmentSubmission) (Enrollment, error) {
	isDraft := true
	e, err := answer(f, MethodSubmitEnrollment, req, func() Enrollment {
		e := f.enrollments[req.EnrollmentID]
		isDraft = e.Status == EnrollmentDraft
		e.Status = EnrollmentClearinghouseAction
		return e
	})
	if !isDraft {
		return Enrollment{}, &Error{Kind: Refused, Message: "only a draft can be submitted"}
	}
	return f.keep(e, err)
}

func (f *Fake) keep(e Enrollment, err error) (Enrollment, error) {
	if err == nil {
		f.mu.Lock()
		f.enrollments[e.ID] = e
		f.mu.Unlock()
	}
	return e, err
}

// RetrieveEnrollment answers with the enrollment CreateEnrollment recorded,
// or a test's script.
func (f *Fake) RetrieveEnrollment(_ context.Context, enrollmentID string) (Enrollment, error) {
	return answer(f, MethodRetrieveEnrollment, enrollmentID, func() Enrollment {
		if e, ok := f.enrollments[enrollmentID]; ok {
			return e
		}
		return Enrollment{ID: enrollmentID, Status: EnrollmentDraft}
	})
}

// CompleteEnrollmentTask closes the task, with a document id when it carried
// a document, unless a test scripted otherwise.
func (f *Fake) CompleteEnrollmentTask(_ context.Context, task TaskCompletion) (TaskReceipt, error) {
	return answer(f, MethodCompleteEnrollmentTask, task, func() TaskReceipt {
		if task.Document == nil {
			return TaskReceipt{}
		}
		return TaskReceipt{DocumentID: f.id("doc")}
	})
}

// DownloadEnrollmentDocument answers a small PDF, or a test's script.
func (f *Fake) DownloadEnrollmentDocument(_ context.Context, documentID string) ([]byte, error) {
	return answer(f, MethodDownloadEnrollmentDocument, documentID, func() []byte {
		return []byte("%PDF-1.4\n%%EOF\n")
	})
}

// SubmitClaim accepts the claim. Its references derive from the
// Idempotency-Key, so a repeat of the same key answers the same receipt, as
// the real clearinghouse does; a test scripts a refusal or a transport error.
func (f *Fake) SubmitClaim(_ context.Context, req ClaimSubmission) (SubmissionReceipt, error) {
	return answer(f, MethodSubmitClaim, req, func() SubmissionReceipt {
		return SubmissionReceipt{Accepted: true, ClaimID: "clm_fake_" + req.IdempotencyKey, SubmissionID: "sbm_fake_" + req.IdempotencyKey}
	})
}

// CheckClaimStatus answers with no claims unless a test scripted otherwise.
func (f *Fake) CheckClaimStatus(_ context.Context, req ClaimStatusRequest) (ClaimStatusResult, error) {
	return answer(f, MethodCheckClaimStatus, req, func() ClaimStatusResult { return ClaimStatusResult{} })
}

// RetrieveClaimAcknowledgment answers with an empty acknowledgment unless a
// test scripted otherwise.
func (f *Fake) RetrieveClaimAcknowledgment(_ context.Context, transactionID string) (ClaimAcknowledgment, error) {
	return answer(f, MethodRetrieveClaimAcknowledgment, transactionID, func() ClaimAcknowledgment { return ClaimAcknowledgment{} })
}

// RetrieveRemittance answers with an empty remittance unless a test scripted
// otherwise.
func (f *Fake) RetrieveRemittance(_ context.Context, transactionID string) (Remittance, error) {
	return answer(f, MethodRetrieveRemittance, transactionID, func() Remittance { return Remittance{} })
}

// VerifyWebhook runs the same signature check the real adapter runs, so a
// route test against the Fake proves the refusal and not a stub.
func (*Fake) VerifyWebhook(header http.Header, body []byte, secret string, now time.Time) (Event, error) {
	return VerifyEvent(header, body, secret, now)
}
