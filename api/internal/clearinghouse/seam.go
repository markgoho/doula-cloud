package clearinghouse

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
)

// SeamPrefix is where the end-to-end stack's seam answers.
const SeamPrefix = "/api/e2e/clearinghouse/"

// SeamFailure is a failed call, as a spec writes it.
type SeamFailure struct {
	Kind    ErrorKind
	Status  int
	Message string
}

// SeamScript is one answer a spec queues for the Fake: Value, shaped as the
// method's result type, or Error, which makes the call fail.
type SeamScript struct {
	Method string
	Value  jsontext.Value
	Error  *SeamFailure
}

// Seam is the handler a spec scripts the Fake through and reads its call log
// from. It is mounted only on the end-to-end stack (stackswitch.Seam), never
// by a deployed service.
func Seam(f *Fake) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST "+SeamPrefix+"script", func(w http.ResponseWriter, r *http.Request) {
		var s SeamScript
		if !apierr.DecodeJSON(w, r, &s) {
			return
		}
		if err := s.queue(f); err != nil {
			apierr.WriteError(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET "+SeamPrefix+"calls", func(w http.ResponseWriter, r *http.Request) {
		method := r.URL.Query().Get("method")
		calls := f.CallLog()
		if method != "" {
			calls = f.Calls(method)
		}
		apierr.WriteJSON(w, http.StatusOK, calls)
	})
	return mux
}

func queueValue[T any](f *Fake, s SeamScript) error {
	var v T
	if err := json.Unmarshal(s.Value, &v); err != nil {
		return fmt.Errorf("%s: value: %w", s.Method, err)
	}
	Script(f, s.Method, v, nil)
	return nil
}

func (s SeamScript) queue(f *Fake) error {
	if s.Error != nil {
		f.Fail(s.Method, &Error{Kind: s.Error.Kind, Status: s.Error.Status, Message: s.Error.Message})
		return nil
	}
	switch s.Method {
	case MethodCheckEligibility:
		return queueValue[EligibilityResult](f, s)
	case MethodFindProvider, MethodRegisterProvider:
		return queueValue[RegisteredProvider](f, s)
	case MethodCreateEnrollment, MethodSubmitEnrollment, MethodRetrieveEnrollment:
		return queueValue[Enrollment](f, s)
	case MethodCompleteEnrollmentTask:
		return queueValue[TaskReceipt](f, s)
	case MethodDownloadEnrollmentDocument:
		return queueValue[[]byte](f, s)
	case MethodSubmitClaim:
		return queueValue[SubmissionReceipt](f, s)
	case MethodCheckClaimStatus:
		return queueValue[ClaimStatusResult](f, s)
	case MethodRetrieveClaimAcknowledgment:
		return queueValue[[]ClaimAcknowledgment](f, s)
	case MethodRetrieveRemittance:
		return queueValue[Remittance](f, s)
	}
	return fmt.Errorf("no method %q", s.Method)
}
