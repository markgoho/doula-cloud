package clearinghouse

import (
	"bytes"
	"cmp"
	"context"
	"crypto/tls"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// Stedi's JSON endpoints. Sandbox and production share them: the key's type
// decides which account answers, never the URL.
const (
	stediHealthcareBase  = "https://healthcare.us.stedi.com"
	stediClaimsBase      = "https://claims.us.stedi.com"
	stediEnrollmentsBase = "https://enrollments.us.stedi.com"

	// stediTimeout is how long Stedi holds an eligibility request for a slow
	// payer (120 seconds); the client waits a little longer rather than cancel
	// early and risk a duplicate.
	stediTimeout = 130 * time.Second

	maxResponseBytes = 8 << 20

	msgNotJSON = "the response was not the JSON expected"
)

// The JSON keys several requests share.
const (
	keyNPI         = "npi"
	keyDateOfBirth = "dateOfBirth"
	keyFirstName   = "firstName"
	keyEncounter   = "encounter"
	keyAddress     = "address"
	keyPerson      = "person"
	keyName        = "name"
	keyValue       = "value"
	keyMemberID    = "memberId"
	keyLastName    = "lastName"
	keyGender      = "gender"
	keyOrg         = "organization"
	keyOrgName     = "organizationName"
	keySubscriber  = "subscriber"
	keyCity        = "city"
	keyState       = "state"
)

const (
	// documentPolls times DocumentPoll is twice the ten seconds Stedi says a
	// document takes at most.
	documentPolls    = 40
	maxDocumentBytes = 20 << 20
)

// Stedi is the Client adapter for Stedi's JSON APIs. It sends and reads JSON
// only; it holds no X12.
type Stedi struct {
	apiKey string
	// HTTP is the client every call goes through.
	HTTP *http.Client
	// Healthcare, Claims and Enrollments are the base URLs, overridable so a
	// test can point them at a local server.
	Healthcare  string
	Claims      string
	Enrollments string
	// DocumentPoll is the wait between two reads of an uploaded document's
	// status.
	DocumentPoll time.Duration
}

// NewStedi returns the adapter for apiKey. A nil httpClient gets one with
// Stedi's own payer-wait timeout.
func NewStedi(apiKey string, httpClient *http.Client) *Stedi {
	if httpClient == nil {
		httpClient = &http.Client{Timeout: stediTimeout}
	}
	return &Stedi{
		apiKey: apiKey, HTTP: httpClient,
		Healthcare: stediHealthcareBase, Claims: stediClaimsBase, Enrollments: stediEnrollmentsBase,
		DocumentPoll: 500 * time.Millisecond,
	}
}

// request is one call: where, how it authenticates, what it sends.
type request struct {
	method string
	url    string
	// bearerKey sends "Key <key>" as Stedi's claims endpoint does; the others
	// send the bare key.
	bearerKey      bool
	idempotencyKey string
	body           any
	// answers400 reads the body of a 400 into out, for the one endpoint that
	// says there which of its edits a claim failed.
	answers400 bool
}

func (s *Stedi) do(ctx context.Context, rq request, out any) error {
	var reader io.Reader
	if rq.body != nil {
		b, err := json.Marshal(rq.body)
		if err != nil {
			// coverage:ignore reason: every body is a map of strings, numbers and booleans, which always encode
			return &Error{Kind: Refused, Message: "the request could not be encoded"}
		}
		reader = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, rq.method, rq.url, reader)
	if err != nil {
		return &Error{Kind: Refused, Message: "the request could not be built"}
	}
	req.Header.Set("Authorization", s.apiKey)
	if rq.bearerKey {
		req.Header.Set("Authorization", "Key "+s.apiKey)
	}
	req.Header.Set("Accept", "application/json")
	if rq.body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if rq.idempotencyKey != "" {
		req.Header.Set("Idempotency-Key", rq.idempotencyKey)
	}

	resp, err := s.HTTP.Do(req)
	if err != nil {
		return transportError(err)
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if err != nil {
		// coverage:ignore reason: the connection dropping mid-body, which a local test server cannot stage
		return transportError(err)
	}
	if resp.StatusCode >= http.StatusBadRequest && (!rq.answers400 || resp.StatusCode != http.StatusBadRequest) {
		return refusedBy(resp.StatusCode, raw)
	}
	if rawOut, ok := out.(*[]byte); ok {
		*rawOut = raw
		return nil
	}
	if out == nil {
		return nil
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return &Error{Kind: Unavailable, Status: resp.StatusCode, Message: msgNotJSON}
	}
	return nil
}

// transportError names the fault and never carries the cause's text: a URL can
// hold an id, and nothing here should reach a log with a person's data in it.
func transportError(err error) *Error {
	var netErr net.Error
	if errors.Is(err, context.DeadlineExceeded) || (errors.As(err, &netErr) && netErr.Timeout()) {
		return &Error{Kind: Timeout, Message: "no answer in time", cause: err}
	}
	return &Error{Kind: Unavailable, Message: "could not be reached: " + connectionFault(err), cause: err}
}

func connectionFault(err error) string {
	if errno, ok := errors.AsType[syscall.Errno](err); ok {
		return errno.Error()
	}
	if _, ok := errors.AsType[*net.DNSError](err); ok {
		return "its address was not found"
	}
	if _, ok := errors.AsType[*tls.CertificateVerificationError](err); ok {
		return "its certificate was not trusted"
	}
	if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return "it closed the connection"
	}
	if errors.Is(err, context.Canceled) {
		return "the request was canceled"
	}
	if sent, ok := errors.AsType[*url.Error](err); ok {
		err = sent.Err
	}
	return fmt.Sprintf("the request failed with a %T", err)
}

func statusError(status int) *Error {
	switch {
	case status == http.StatusConflict:
		return &Error{Kind: InFlight, Status: status, Message: "the same Idempotency-Key is still being processed"}
	case status == http.StatusTooManyRequests || status >= http.StatusInternalServerError:
		return &Error{Kind: Unavailable, Status: status, Message: "the clearinghouse could not answer"}
	default:
		return &Error{Kind: Refused, Status: status, Message: "the clearinghouse refused the request"}
	}
}

var stediFieldPath = regexp.MustCompile(`^(/[A-Za-z0-9]{1,40}){1,8}$`)

const maxRefusedFields = 20

// refusedBy is statusError with the fields Stedi's schema refused. It names
// them and leaves out Stedi's own words, which can repeat what a field held.
func refusedBy(status int, raw []byte) *Error {
	e := statusError(status)
	var answer struct {
		Errors []struct {
			Path string `json:"path"`
		} `json:"errors"`
	}
	if e.Kind != Refused || json.Unmarshal(raw, &answer) != nil {
		return e
	}
	var fields []string
	for _, refused := range answer.Errors {
		if len(fields) < maxRefusedFields && stediFieldPath.MatchString(refused.Path) && !slices.Contains(fields, refused.Path) {
			fields = append(fields, refused.Path)
		}
	}
	if len(fields) > 0 {
		e.Message += " for " + strings.Join(fields, ", ")
	}
	return e
}

func stediDate(d string) Date {
	if len(d) == 8 && !strings.Contains(d, "-") {
		return Date(d[:4] + "-" + d[4:6] + "-" + d[6:])
	}
	return Date(d)
}

func compactDate(d Date) string { return strings.ReplaceAll(string(d), "-", "") }

// cents parses an amount a response gives as a number or a string.
type cents int64

func (c *cents) UnmarshalJSON(b []byte) error {
	s := strings.Trim(strings.TrimSpace(string(b)), `"`)
	if s == "" || s == "null" {
		*c = 0
		return nil
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return fmt.Errorf("amount %q: %w", s, err)
	}
	*c = cents(f*100 + sign(f)*0.5)
	return nil
}

func sign(f float64) float64 {
	if f < 0 {
		return -1
	}
	return 1
}

func dollars(c int64) string {
	return fmt.Sprintf("%d.%02d", c/100, c%100)
}

// CheckEligibility posts to Stedi's eligibility API.
func (s *Stedi) CheckEligibility(ctx context.Context, req EligibilityRequest) (EligibilityResult, error) {
	service := req.ServiceTypeCode
	if service == "" {
		service = "30"
	}
	encounter := map[string]any{"services": []map[string]any{{"system": "STC", keyValue: service}}}
	if req.DateOfService != "" {
		encounter["dates"] = map[string]any{"service": map[string]any{"start": string(req.DateOfService)}}
	}
	body := map[string]any{
		"payerId":  req.PayerID,
		"provider": map[string]any{keyNPI: req.ProviderNPI},
		keySubscriber: map[string]any{
			keyMemberID: req.MemberID, keyDateOfBirth: string(req.DateOfBirth),
			keyName: map[string]any{keyPerson: map[string]any{keyFirstName: req.Name.FirstName, keyLastName: req.Name.LastName}},
		},
		keyEncounter: encounter,
	}
	var raw []byte
	if err := s.do(ctx, request{method: http.MethodPost, url: s.Healthcare + "/2026-06-01/eligibility-check", body: body}, &raw); err != nil {
		return EligibilityResult{}, err
	}
	var resp struct {
		Payer struct {
			Name struct {
				Organization string `json:"organization"`
			} `json:"name"`
		} `json:"payer"`
		Plans []struct {
			Benefits struct {
				Statuses []struct {
					Status      string `json:"status"`
					Description string `json:"planCoverageDescription"`
				} `json:"statuses"`
			} `json:"benefits"`
		} `json:"plans"`
		Subscriber struct {
			Name struct {
				Person struct {
					FirstName string `json:"firstName"`
					LastName  string `json:"lastName"`
				} `json:"person"`
			} `json:"name"`
			DateOfBirth string `json:"dateOfBirth"`
			Dates       struct {
				Plan struct {
					Start string `json:"start"`
					End   string `json:"end"`
				} `json:"plan"`
			} `json:"dates"`
		} `json:"subscriber"`
		Errors []struct {
			Code        string `json:"code"`
			Description string `json:"description"`
			Followup    string `json:"followupAction"`
		} `json:"errors"`
	}
	if err := json.Unmarshal(raw, &resp); err != nil {
		return EligibilityResult{}, &Error{Kind: Unavailable, Message: msgNotJSON}
	}
	result := EligibilityResult{
		Name:        Person{FirstName: resp.Subscriber.Name.Person.FirstName, LastName: resp.Subscriber.Name.Person.LastName},
		DateOfBirth: stediDate(resp.Subscriber.DateOfBirth),
		Raw:         raw,
	}
	for _, p := range resp.Plans {
		plan := Plan{
			PayerName: resp.Payer.Name.Organization,
			From:      stediDate(resp.Subscriber.Dates.Plan.Start), Through: stediDate(resp.Subscriber.Dates.Plan.End),
		}
		for _, b := range p.Benefits.Statuses {
			if b.Status == "ACTIVE_COVERAGE" {
				plan.Active = true
			}
			if plan.Name == "" {
				plan.Name = b.Description
			}
		}
		result.Plans = append(result.Plans, plan)
	}
	for _, e := range resp.Errors {
		result.Rejections = append(result.Rejections, Rejection{Code: e.Code, Description: e.Description, Followup: e.Followup})
	}
	return result, nil
}

var stediTransactionKeys = map[string]string{
	TransactionEligibility: "eligibilityCheck",
	TransactionClaimStatus: "claimStatus",
	TransactionClaims:      "professionalClaimSubmission",
	TransactionRemittance:  "claimPayment",
}

var stediStatuses = map[string]EnrollmentStatus{
	"DRAFT":                    EnrollmentDraft,
	"SUBMITTED":                EnrollmentClearinghouseAction,
	"STEDI_ACTION_REQUIRED":    EnrollmentClearinghouseAction,
	"PROVIDER_ACTION_REQUIRED": EnrollmentProviderAction,
	"PROVISIONING":             EnrollmentProvisioning,
	"LIVE":                     EnrollmentLive,
	"REJECTED":                 EnrollmentRejected,
	"CANCELED":                 EnrollmentCanceled,
}

func stediContact(c Contact) map[string]any {
	return map[string]any{
		keyFirstName: c.FirstName, keyLastName: c.LastName, "email": c.Email, "phone": c.Phone,
		"streetAddress1": c.Address.Line1, "streetAddress2": c.Address.Line2,
		keyCity: c.Address.City, keyState: c.Address.State, "zipCode": stediZIP(c.Address.PostalCode),
	}
}

func stediZIP(postalCode string) string {
	digits := zip(postalCode)
	if len(digits) == 9 {
		return digits[:5] + "-" + digits[5:]
	}
	return digits
}

// stediPracticeMark names the Practice that registered a provider record, in a
// contact of its own on that record. Stedi never sends a provider record's
// contacts on to a payer.
const stediPracticeMark = "DoulaCloud Practice "

// FindProvider looks the pair up in Stedi's list and reads the record for the
// Practice it is marked with.
func (s *Stedi) FindProvider(ctx context.Context, q ProviderQuery) (RegisteredProvider, error) {
	taxID := zip(q.TaxID)
	params := url.Values{"providerNpis": {q.NPI}, "providerTaxIds": {taxID}}
	for {
		var page struct {
			Items []struct {
				ID    string `json:"id"`
				NPI   string `json:"npi"`
				TaxID string `json:"taxId"`
			} `json:"items"`
			Next string `json:"nextPageToken"`
		}
		if err := s.do(ctx, request{method: http.MethodGet, url: s.Enrollments + "/2024-09-01/providers?" + params.Encode()}, &page); err != nil {
			return RegisteredProvider{}, err
		}
		for _, item := range page.Items {
			if item.NPI == q.NPI && item.TaxID == taxID {
				return s.registeredProvider(ctx, item.ID)
			}
		}
		if page.Next == "" {
			return RegisteredProvider{}, nil
		}
		params.Set("pageToken", page.Next)
	}
}

func (s *Stedi) registeredProvider(ctx context.Context, id string) (RegisteredProvider, error) {
	var record struct {
		Contacts []struct {
			Organization string `json:"organizationName"`
		} `json:"contacts"`
	}
	if err := s.do(ctx, request{method: http.MethodGet, url: s.Enrollments + "/2024-09-01/providers/" + url.PathEscape(id)}, &record); err != nil {
		return RegisteredProvider{}, err
	}
	p := RegisteredProvider{ID: id}
	for _, c := range record.Contacts {
		if practiceID, isMark := strings.CutPrefix(c.Organization, stediPracticeMark); isMark {
			p.PracticeID = practiceID
		}
	}
	return p, nil
}

// RegisterProvider creates the provider record, marked with the Practice.
func (s *Stedi) RegisterProvider(ctx context.Context, req ProviderRegistration) (RegisteredProvider, error) {
	mark := stediContact(req.Provider.Contact)
	delete(mark, keyFirstName)
	delete(mark, keyLastName)
	mark[keyOrgName] = stediPracticeMark + req.PracticeID
	var created struct {
		ID string `json:"id"`
	}
	err := s.do(ctx, request{method: http.MethodPost, url: s.Enrollments + "/2024-09-01/providers", body: map[string]any{
		keyName: req.Provider.Name, keyNPI: req.Provider.NPI, "taxId": zip(req.Provider.TaxID), "taxIdType": "EIN",
		"contacts": []map[string]any{stediContact(req.Provider.Contact), mark},
	}}, &created)
	if err != nil {
		return RegisteredProvider{}, err
	}
	return RegisteredProvider{ID: created.ID, PracticeID: req.PracticeID}, nil
}

// stediEnrollmentBody is what Create Enrollment and Update Enrollment both
// take. It names no requestedEffectiveDate: Stedi refuses the whole request
// where the payer does not support one, as New York Medicaid does not, and
// uses the day of submission without it.
func stediEnrollmentBody(req EnrollmentRequest, status string) map[string]any {
	transactions := map[string]any{}
	for _, t := range req.Transactions {
		transactions[stediTransactionKeys[t]] = map[string]any{"enroll": true}
	}
	return map[string]any{
		"provider": map[string]any{"id": req.ProviderID}, "payer": map[string]any{"idOrAlias": req.PayerID},
		"transactions": transactions, "userEmail": req.UserEmail, "status": status,
		"primaryContact": stediContact(req.Contact),
	}
}

// CreateEnrollment creates the enrollment as a DRAFT, which Stedi saves and
// does not process.
func (s *Stedi) CreateEnrollment(ctx context.Context, req EnrollmentRequest) (Enrollment, error) {
	return s.writeEnrollment(ctx, "/2024-09-01/enrollments", stediEnrollmentBody(req, "DRAFT"))
}

// SubmitEnrollment moves a DRAFT on with Update Enrollment, which replaces the
// whole request and takes only a DRAFT.
func (s *Stedi) SubmitEnrollment(ctx context.Context, req EnrollmentSubmission) (Enrollment, error) {
	return s.writeEnrollment(ctx, "/2024-09-01/enrollments/"+url.PathEscape(req.EnrollmentID),
		stediEnrollmentBody(req.Request, "STEDI_ACTION_REQUIRED"))
}

func (s *Stedi) writeEnrollment(ctx context.Context, path string, body map[string]any) (Enrollment, error) {
	var resp stediEnrollment
	if err := s.do(ctx, request{method: http.MethodPost, url: s.Enrollments + path, body: body}, &resp); err != nil {
		return Enrollment{}, err
	}
	return resp.enrollment()
}

var stediFieldTypes = map[string]string{"TEXT": FieldText, "DOCUMENT": FieldDocument}

// stediDocumentID is the id in a link to a document Stedi holds, empty for any
// other link. Stedi answers those links only to a call that carries the key.
func stediDocumentID(link string) string {
	path, held := strings.CutPrefix(link, stediEnrollmentsBase+"/2024-09-01/documents/")
	id, isDownload := strings.CutSuffix(path, "/download")
	if !held || !isDownload {
		return ""
	}
	return id
}

// stediTaskLink reads one link of a task. ok is false for a URL a browser must
// not be given, which is any that is not http or https.
func stediTaskLink(label, link string) (out TaskLink, ok bool) {
	label = strings.TrimSpace(label)
	if id := stediDocumentID(link); id != "" {
		return TaskLink{Label: cmp.Or(label, "Form"), DocumentID: id}, true
	}
	parsed, err := url.Parse(link)
	if err != nil || parsed.Host == "" || (parsed.Scheme != "https" && parsed.Scheme != "http") {
		return TaskLink{}, false
	}
	return TaskLink{Label: cmp.Or(label, parsed.Host), URL: link}, true
}

// stediEnrollment is an enrollment as Stedi's Create, Update and Retrieve
// Enrollment all answer it.
type stediEnrollment struct {
	ID       string `json:"id"`
	Status   string `json:"status"`
	Reason   string `json:"reason"`
	Provider struct {
		ID string `json:"id"`
	} `json:"provider"`
	Payer struct {
		StediID   string `json:"stediPayerId"`
		Submitted string `json:"submittedPayerIdOrAlias"`
	} `json:"payer"`
	Transactions map[string]struct {
		Enroll bool `json:"enroll"`
	} `json:"transactions"`
	Documents []struct {
		ID     string `json:"id"`
		Status string `json:"status"`
	} `json:"documents"`
	Tasks []struct {
		ID               string `json:"id"`
		ResponsibleParty string `json:"responsibleParty"`
		IsComplete       bool   `json:"isComplete"`
		Definition       struct {
			ManualTask struct {
				Instructions string `json:"instructions"`
				Fields       []struct {
					Key         string `json:"key"`
					Type        string `json:"fieldType"`
					Label       string `json:"label"`
					Description string `json:"description"`
				} `json:"fields"`
				Links []struct {
					Label string `json:"label"`
					URL   string `json:"url"`
				} `json:"links"`
			} `json:"manualTask"`
		} `json:"definition"`
	} `json:"tasks"`
}

// payerID is the id the request named the payer by, when Stedi has it.
func (r stediEnrollment) payerID() string {
	if r.Payer.Submitted != "" {
		return r.Payer.Submitted
	}
	return r.Payer.StediID
}

func (r stediEnrollment) enrollment() (Enrollment, error) {
	status, known := stediStatuses[r.Status]
	if !known {
		return Enrollment{}, &Error{Kind: Unavailable, Message: "the enrollment has a status DoulaCloud does not know"}
	}
	e := Enrollment{ID: r.ID, ProviderID: r.Provider.ID, PayerID: r.payerID(), Status: status, Note: r.Reason}
	for kind, key := range stediTransactionKeys {
		if r.Transactions[key].Enroll {
			e.Transactions = append(e.Transactions, kind)
		}
	}
	for _, t := range r.Tasks {
		task := EnrollmentTask{
			ID: t.ID, Complete: t.IsComplete, Instructions: t.Definition.ManualTask.Instructions,
			ResponsibleParty: TaskForProvider,
		}
		if t.ResponsibleParty != "PROVIDER" {
			task.ResponsibleParty = TaskForClearinghouse
		}
		for _, f := range t.Definition.ManualTask.Fields {
			kind, known := stediFieldTypes[f.Type]
			if !known {
				kind = FieldUnknown
			}
			task.Fields = append(task.Fields, TaskField{Key: f.Key, Type: kind, Label: f.Label, Description: f.Description})
		}
		for _, link := range t.Definition.ManualTask.Links {
			if l, ok := stediTaskLink(link.Label, link.URL); ok {
				task.Links = append(task.Links, l)
			}
		}
		e.Tasks = append(e.Tasks, task)
	}
	return e, nil
}

// RetrieveEnrollment reads one enrollment.
func (s *Stedi) RetrieveEnrollment(ctx context.Context, enrollmentID string) (Enrollment, error) {
	var resp stediEnrollment
	if err := s.do(ctx, request{method: http.MethodGet, url: s.Enrollments + "/2024-09-01/enrollments/" + url.PathEscape(enrollmentID)}, &resp); err != nil {
		return Enrollment{}, err
	}
	return resp.enrollment()
}

// CompleteEnrollmentTask completes the task with one value for each field,
// under the field's own key. A document is uploaded first, and the task waits
// until Stedi reports it uploaded.
func (s *Stedi) CompleteEnrollmentTask(ctx context.Context, task TaskCompletion) (TaskReceipt, error) {
	var receipt TaskReceipt
	values := make([]map[string]any, 0, len(task.Values)+1)
	for _, v := range task.Values {
		values = append(values, map[string]any{"key": v.Key, keyValue: map[string]any{"text": v.Text}})
	}
	if task.Document != nil {
		id, err := s.uploadDocument(ctx, task)
		if err != nil {
			return TaskReceipt{}, err
		}
		receipt.DocumentID = id
		values = append(values, map[string]any{
			"key": task.Document.Key, keyValue: map[string]any{"document": map[string]any{"documentId": id}},
		})
	}
	body := map[string]any{"completed": true}
	if len(values) > 0 {
		body["responseData"] = map[string]any{"manualTask": map[string]any{"values": values}}
	}
	if err := s.do(ctx, request{
		method: http.MethodPost, url: s.Enrollments + "/2024-09-01/tasks/" + url.PathEscape(task.TaskID), body: body,
	}, nil); err != nil {
		return TaskReceipt{}, err
	}
	return receipt, nil
}

func (s *Stedi) uploadDocument(ctx context.Context, task TaskCompletion) (string, error) {
	var slot struct {
		UploadURL  string `json:"uploadUrl"`
		DocumentID string `json:"documentId"`
	}
	if err := s.do(ctx, request{
		method: http.MethodPost, url: s.Enrollments + "/2024-09-01/enrollments/" + url.PathEscape(task.EnrollmentID) + "/documents",
		body: map[string]any{keyName: task.Document.Name, "taskId": task.TaskID},
	}, &slot); err != nil {
		return "", err
	}
	if _, err := s.presigned(ctx, http.MethodPut, slot.UploadURL, task.Document.PDF); err != nil {
		return "", err
	}
	for range documentPolls {
		var resp stediEnrollment
		if err := s.do(ctx, request{method: http.MethodGet, url: s.Enrollments + "/2024-09-01/enrollments/" + url.PathEscape(task.EnrollmentID)}, &resp); err != nil {
			return "", err
		}
		for _, d := range resp.Documents {
			if d.ID == slot.DocumentID && d.Status == "UPLOADED" {
				return slot.DocumentID, nil
			}
		}
		select {
		case <-ctx.Done():
			return "", transportError(ctx.Err())
		case <-time.After(s.DocumentPoll):
		}
	}
	return "", &Error{Kind: Timeout, Message: "the document was not taken in time"}
}

// presigned calls a URL that carries its own authorization, so the key is
// never sent to it.
func (s *Stedi) presigned(ctx context.Context, method, link string, pdf []byte) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, method, link, bytes.NewReader(pdf))
	if err != nil {
		return nil, &Error{Kind: Refused, Message: "the document URL was not usable"}
	}
	if method == http.MethodPut {
		req.Header.Set("Content-Type", "application/pdf")
	}
	resp, err := s.HTTP.Do(req)
	if err != nil {
		return nil, transportError(err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= http.StatusBadRequest {
		return nil, statusError(resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxDocumentBytes))
	if err != nil {
		// coverage:ignore reason: the connection dropping mid-body, which a local test server cannot stage
		return nil, transportError(err)
	}
	return body, nil
}

// DownloadEnrollmentDocument asks Stedi for the document's own short-lived URL
// and reads it.
func (s *Stedi) DownloadEnrollmentDocument(ctx context.Context, documentID string) ([]byte, error) {
	var slot struct {
		DownloadURL string `json:"downloadUrl"`
	}
	if err := s.do(ctx, request{
		method: http.MethodGet, url: s.Enrollments + "/2024-09-01/documents/" + url.PathEscape(documentID) + "/download",
	}, &slot); err != nil {
		return nil, err
	}
	return s.presigned(ctx, http.MethodGet, slot.DownloadURL, nil)
}

var stediGenders = map[string]string{"F": "FEMALE", "M": "MALE"}

func stediGender(g string) string {
	if v, ok := stediGenders[strings.ToUpper(g)]; ok {
		return v
	}
	return "UNKNOWN"
}

func zip(s string) string {
	return strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, s)
}

func icd(code string) string { return strings.ReplaceAll(code, ".", "") }

func stediAddress(a Address) map[string]any {
	out := map[string]any{"addressLine1": a.Line1, keyCity: a.City, keyState: a.State, "postalCode": zip(a.PostalCode)}
	if a.Line2 != "" {
		out["addressLine2"] = a.Line2
	}
	return out
}

// splitName splits a full name, first name first, at its last space.
func splitName(full string) (first, last string) {
	full = strings.TrimSpace(full)
	if i := strings.LastIndex(full, " "); i >= 0 {
		return full[:i], full[i+1:]
	}
	return "", full
}

func stediPerson(full string) map[string]any {
	first, last := splitName(full)
	return map[string]any{keyPerson: map[string]any{keyFirstName: first, keyLastName: last}}
}

func stediBillingName(p Provider) map[string]any {
	if p.Person != "" {
		return stediPerson(p.Person)
	}
	return map[string]any{keyOrg: p.Name}
}

func stediInsuranceType(kind string) string {
	if kind == InsuranceMedicaid {
		return "MEDICAID"
	}
	return "OTHER"
}

// SubmitClaim posts one professional claim with its Idempotency-Key. Only
// Stedi's older endpoint has a field for a delay reason, so a claim that
// carries one goes there.
func (s *Stedi) SubmitClaim(ctx context.Context, req ClaimSubmission) (SubmissionReceipt, error) {
	if req.DelayReasonCode != "" {
		return s.submitDelayedClaim(ctx, req)
	}
	lines := make([]map[string]any, 0, len(req.Lines))
	for _, l := range req.Lines {
		diagnoses := make([]string, 0, len(l.Diagnoses))
		for _, d := range l.Diagnoses {
			diagnoses = append(diagnoses, icd(d))
		}
		procedure := map[string]any{"code": l.ProcedureCode}
		if len(l.Modifiers) > 0 {
			procedure["modifiers"] = l.Modifiers
		}
		line := map[string]any{
			"procedureCode":        procedure,
			"lineItemChargeAmount": dollars(l.ChargeCents), "units": strconv.Itoa(l.Units), "diagnosisCodes": diagnoses,
			"datesOfService":        map[string]any{"start": string(l.ServiceDate), "end": string(l.ServiceDate)},
			"placeOfService":        l.PlaceOfService,
			"lineItemControlNumber": l.ControlNumber,
		}
		if l.RenderingNPI != "" {
			line["renderingProvider"] = map[string]any{keyName: stediPerson(l.RenderingName), "identifiers": map[string]any{keyNPI: l.RenderingNPI}}
		}
		lines = append(lines, line)
	}
	encounter := map[string]any{}
	if len(req.Diagnoses) > 0 {
		encounter["primaryDiagnosisCode"] = icd(req.Diagnoses[0])
		var more []string
		for _, d := range req.Diagnoses[1:] {
			more = append(more, icd(d))
		}
		if len(more) > 0 {
			encounter["additionalDiagnosisCodes"] = more
		}
	}
	if rs := req.Resubmission; rs != nil {
		code := "REPLACEMENT_OF_PRIOR_CLAIM"
		if rs.Void {
			code = "CANCELLATION_OF_PRIOR_CLAIM"
		}
		encounter["resubmission"] = map[string]any{"code": code, "originalReferenceNumber": rs.PayerClaimNumber}
	}
	person := map[string]any{keyFirstName: req.Subscriber.FirstName, keyLastName: req.Subscriber.LastName}
	body := map[string]any{
		"purpose": "CHARGEABLE",
		"payer":   map[string]any{"id": req.PayerID, keyName: map[string]any{keyOrg: req.PayerName}},
		"insured": map[string]any{
			keyMemberID: req.MemberID, keyName: map[string]any{keyPerson: person}, keyDateOfBirth: string(req.DateOfBirth),
			keyGender: stediGender(req.Gender), keyAddress: stediAddress(req.SubscriberAddress),
			"insuranceType": stediInsuranceType(req.InsuranceType), "paymentResponsibilityLevelCode": "PRIMARY",
		},
		keyEncounter:   encounter,
		"serviceLines": lines,
		"authorization": map[string]any{
			"providerSignature": "ON_FILE", "providerAcceptsAssignment": "ASSIGNED",
			"insuredAuthorizesAssignment": "YES", "patientReleasesMedicalInfo": "YES",
		},
		"submitter": map[string]any{
			keyName:   map[string]any{keyOrg: req.BillingProvider.Name},
			"contact": map[string]any{"phoneNumber": zip(req.BillingProvider.Contact.Phone)},
		},
		"billing": map[string]any{
			"patientControlNumber": req.PatientControlNumber, "totalCharge": dollars(req.TotalChargeCents),
			"billingProvider": map[string]any{
				keyName:       stediBillingName(req.BillingProvider),
				"identifiers": map[string]any{keyNPI: req.BillingProvider.NPI, "taxonomyCode": req.Taxonomy},
				keyAddress:    stediAddress(req.BillingAddress),
			},
			"taxId": map[string]any{"ein": zip(req.BillingProvider.TaxID)},
		},
	}
	var resp struct {
		ClaimID      string `json:"claimId"`
		SubmissionID string `json:"submissionId"`
		Errors       []struct {
			Description string `json:"description"`
		} `json:"errors"`
	}
	err := s.do(ctx, request{
		method: http.MethodPost, url: s.Claims + "/2025-03-07/professional-claim-submissions",
		bearerKey: true, idempotencyKey: req.IdempotencyKey, body: body,
	}, &resp)
	if err != nil {
		return SubmissionReceipt{}, err
	}
	receipt := SubmissionReceipt{Accepted: len(resp.Errors) == 0, ClaimID: resp.ClaimID, SubmissionID: resp.SubmissionID}
	for _, e := range resp.Errors {
		receipt.Problems = append(receipt.Problems, e.Description)
	}
	return receipt, nil
}

func (s *Stedi) submitDelayedClaim(ctx context.Context, req ClaimSubmission) (SubmissionReceipt, error) {
	diagnoses := make([]map[string]any, 0, len(req.Diagnoses))
	for i, d := range req.Diagnoses {
		kind := "ABF"
		if i == 0 {
			kind = "ABK"
		}
		diagnoses = append(diagnoses, map[string]any{"diagnosisTypeCode": kind, "diagnosisCode": icd(d)})
	}
	lines := make([]map[string]any, 0, len(req.Lines))
	for _, l := range req.Lines {
		pointers := make([]string, 0, len(l.Diagnoses))
		for _, d := range l.Diagnoses {
			pointers = append(pointers, strconv.Itoa(slices.Index(req.Diagnoses, d)+1))
		}
		service := map[string]any{
			"procedureIdentifier": "HC", "procedureCode": l.ProcedureCode, "lineItemChargeAmount": dollars(l.ChargeCents),
			"measurementUnit": "UN", "serviceUnitCount": strconv.Itoa(l.Units), "placeOfServiceCode": l.PlaceOfService,
			"compositeDiagnosisCodePointers": map[string]any{"diagnosisCodePointers": pointers},
		}
		if len(l.Modifiers) > 0 {
			service["procedureModifiers"] = l.Modifiers
		}
		line := map[string]any{
			"serviceDate": compactDate(l.ServiceDate), "professionalService": service, "providerControlNumber": l.ControlNumber,
		}
		if l.RenderingNPI != "" {
			first, last := splitName(l.RenderingName)
			line["renderingProvider"] = map[string]any{keyNPI: l.RenderingNPI, keyFirstName: first, keyLastName: last}
		}
		lines = append(lines, line)
	}
	filing := "CI"
	if req.InsuranceType == InsuranceMedicaid {
		filing = "MC"
	}
	place := ""
	if len(req.Lines) > 0 {
		place = req.Lines[0].PlaceOfService
	}
	information := map[string]any{
		"claimFilingCode": filing, "patientControlNumber": req.PatientControlNumber, "claimChargeAmount": dollars(req.TotalChargeCents),
		"placeOfServiceCode": place, "claimFrequencyCode": "1", "delayReasonCode": req.DelayReasonCode,
		"signatureIndicator": "Y", "planParticipationCode": "A", "benefitsAssignmentCertificationIndicator": "Y", "releaseInformationCode": "Y",
		"healthCareCodeInformation": diagnoses, "serviceLines": lines,
	}
	if rs := req.Resubmission; rs != nil {
		information["claimFrequencyCode"] = "7"
		information["claimSupplementalInformation"] = map[string]any{"claimControlNumber": rs.PayerClaimNumber}
	}
	phone := map[string]any{keyName: req.BillingProvider.Name, "phoneNumber": zip(req.BillingProvider.Contact.Phone)}
	billing := map[string]any{
		keyNPI: req.BillingProvider.NPI, "employerId": zip(req.BillingProvider.TaxID), "taxonomyCode": req.Taxonomy,
		keyAddress: stediOlderAddress(req.BillingAddress), "contactInformation": phone,
	}
	if req.BillingProvider.Person == "" {
		billing[keyOrgName] = req.BillingProvider.Name
	} else {
		billing[keyFirstName], billing[keyLastName] = splitName(req.BillingProvider.Person)
	}
	gender := strings.ToUpper(req.Gender)
	if stediGender(gender) == "UNKNOWN" {
		gender = "U"
	}
	body := map[string]any{
		"tradingPartnerServiceId": req.PayerID, "tradingPartnerName": req.PayerName,
		"receiver":  map[string]any{keyOrgName: req.PayerName},
		"submitter": map[string]any{keyOrgName: req.BillingProvider.Name, "contactInformation": phone},
		"billing":   billing,
		keySubscriber: map[string]any{
			keyMemberID: req.MemberID, keyFirstName: req.Subscriber.FirstName, keyLastName: req.Subscriber.LastName,
			keyDateOfBirth: compactDate(req.DateOfBirth), keyGender: gender, "paymentResponsibilityLevelCode": "P",
			keyAddress: stediOlderAddress(req.SubscriberAddress),
		},
		"claimInformation": information,
	}
	var resp struct {
		Status    string `json:"status"`
		Reference struct {
			CorrelationID string `json:"correlationId"`
		} `json:"claimReference"`
		Errors []struct {
			Description string `json:"description"`
		} `json:"errors"`
	}
	if err := s.do(ctx, request{
		method: http.MethodPost, url: s.Healthcare + "/2024-04-01/change/medicalnetwork/professionalclaims/v3/submission",
		idempotencyKey: req.IdempotencyKey, body: body, answers400: true,
	}, &resp); err != nil {
		return SubmissionReceipt{}, err
	}
	if resp.Status != "SUCCESS" && len(resp.Errors) == 0 {
		return SubmissionReceipt{}, statusError(http.StatusBadRequest)
	}
	receipt := SubmissionReceipt{Accepted: len(resp.Errors) == 0, ClaimID: resp.Reference.CorrelationID}
	for _, e := range resp.Errors {
		receipt.Problems = append(receipt.Problems, e.Description)
	}
	return receipt, nil
}

func stediOlderAddress(a Address) map[string]any {
	out := map[string]any{"address1": a.Line1, keyCity: a.City, keyState: a.State, "postalCode": zip(a.PostalCode)}
	if a.Line2 != "" {
		out["address2"] = a.Line2
	}
	return out
}

// CheckClaimStatus posts a real-time claim status request.
func (s *Stedi) CheckClaimStatus(ctx context.Context, req ClaimStatusRequest) (ClaimStatusResult, error) {
	provider := map[string]any{keyNPI: req.ProviderNPI, "providerType": "BillingProvider"}
	if req.ProviderPerson == "" {
		provider[keyOrgName] = req.ProviderOrg
	} else {
		provider[keyFirstName], provider[keyLastName] = splitName(req.ProviderPerson)
	}
	body := map[string]any{
		"tradingPartnerServiceId": req.PayerID,
		"providers":               []map[string]any{provider},
		keySubscriber: map[string]any{
			keyFirstName: req.Name.FirstName, keyLastName: req.Name.LastName,
			keyDateOfBirth: compactDate(req.DateOfBirth), keyGender: req.Gender, keyMemberID: req.MemberID,
		},
		keyEncounter: map[string]any{"beginningDateOfService": compactDate(req.From), "endDateOfService": compactDate(req.Through)},
	}
	var raw []byte
	if err := s.do(ctx, request{method: http.MethodPost, url: s.Healthcare + "/2024-04-01/change/medicalnetwork/claimstatus/v2", body: body}, &raw); err != nil {
		return ClaimStatusResult{}, err
	}
	var resp struct {
		Claims []struct {
			ClaimStatus struct {
				PatientAccountNumber string `json:"patientAccountNumber"`
				CategoryCode         string `json:"statusCategoryCode"`
				StatusCode           string `json:"statusCode"`
				CategoryValue        string `json:"statusCategoryCodeValue"`
				StatusValue          string `json:"statusCodeValue"`
				EffectiveDate        string `json:"effectiveDate"`
				AmountPaid           cents  `json:"amountPaid"`
				CheckNumber          string `json:"checkNumber"`
			} `json:"claimStatus"`
		} `json:"claims"`
	}
	if err := json.Unmarshal(raw, &resp); err != nil {
		return ClaimStatusResult{}, &Error{Kind: Unavailable, Message: msgNotJSON}
	}
	result := ClaimStatusResult{Raw: raw}
	for _, c := range resp.Claims {
		cs := c.ClaimStatus
		result.Claims = append(result.Claims, ClaimStatus{
			PatientControlNumber: cs.PatientAccountNumber, CategoryCode: cs.CategoryCode, StatusCode: cs.StatusCode,
			Category: cs.CategoryValue, Status: cs.StatusValue, EffectiveDate: stediDate(cs.EffectiveDate),
			PaidCents: int64(cs.AmountPaid), CheckNumber: cs.CheckNumber,
		})
	}
	return result, nil
}

const entityClearinghouse = "AY"

// ackStatus is one status of a 277CA, the same shape at every level of it.
type ackStatus struct {
	Entity   string `json:"entityIdentifierCodeValue"`
	Category string `json:"healthCareClaimStatusCategoryCode"`
	Status   string `json:"statusCode"`
	Words    string `json:"statusCodeValue"`
}

// message is a status with the sender's own words or, for a refusal sent
// without any, what its code means.
func (s ackStatus) message(words string) StatusMessage {
	m := StatusMessage{CategoryCode: s.Category, StatusCode: s.Status, Message: words}
	if words == "" && m.Refused() {
		m.Message = s.Words
		if s.Entity != "" {
			m.Message = s.Entity + ": " + s.Words
		}
	}
	return m
}

func messagesOf(statuses []ackStatus, words string) []StatusMessage {
	out := make([]StatusMessage, 0, len(statuses))
	for _, s := range statuses {
		out = append(out, s.message(words))
	}
	return out
}

type ackTransaction struct {
	Receiver []struct {
		Statuses []ackStatus `json:"providerStatuses"`
	} `json:"providerClaimStatuses"`
	Details []struct {
		Provider []struct {
			Statuses []ackStatus `json:"serviceProviderStatuses"`
		} `json:"serviceProviderClaimStatuses"`
		Patients []struct {
			Claims []ackClaim `json:"claims"`
		} `json:"patientClaimStatusDetails"`
	} `json:"claimStatusDetails"`
}

type ackClaim struct {
	ClaimStatus struct {
		PatientAccountNumber  string `json:"patientAccountNumber"`
		TradingPartnerClaimNo string `json:"tradingPartnerClaimNumber"`
		Information           []struct {
			StatusMessage string      `json:"statusMessage"`
			Statuses      []ackStatus `json:"informationStatuses"`
		} `json:"informationClaimStatuses"`
	} `json:"claimStatus"`
	ServiceLines []struct {
		Service []struct {
			StatusMessage string      `json:"statusMessage"`
			Statuses      []ackStatus `json:"serviceStatuses"`
		} `json:"serviceClaimStatuses"`
	} `json:"serviceLines"`
}

func (c ackClaim) statuses() []StatusMessage {
	var out []StatusMessage
	for _, i := range c.ClaimStatus.Information {
		out = append(out, messagesOf(i.Statuses, i.StatusMessage)...)
	}
	for _, line := range c.ServiceLines {
		for _, s := range line.Service {
			out = append(out, messagesOf(s.Statuses, s.StatusMessage)...)
		}
	}
	return out
}

// RetrieveClaimAcknowledgment reads a 277CA. A refusal can sit at any level
// while the claim's own status says it was received, so each claim carries the
// statuses of its lines, its provider and its submission too.
func (s *Stedi) RetrieveClaimAcknowledgment(ctx context.Context, transactionID string) ([]ClaimAcknowledgment, error) {
	var raw []byte
	endpoint := s.Healthcare + "/2024-04-01/change/medicalnetwork/reports/v2/" + url.PathEscape(transactionID) + "/277"
	if err := s.do(ctx, request{method: http.MethodGet, url: endpoint}, &raw); err != nil {
		return nil, err
	}
	var resp struct {
		Transactions []struct {
			Payers []struct {
				EntityIdentifierCode    string           `json:"entityIdentifierCode"`
				ClaimStatusTransactions []ackTransaction `json:"claimStatusTransactions"`
			} `json:"payers"`
		} `json:"transactions"`
	}
	if err := json.Unmarshal(raw, &resp); err != nil {
		return nil, &Error{Kind: Unavailable, Message: msgNotJSON}
	}
	var acks []ClaimAcknowledgment
	for _, t := range resp.Transactions {
		for _, p := range t.Payers {
			for _, cst := range p.ClaimStatusTransactions {
				for _, ack := range cst.acknowledgments() {
					ack.FromClearinghouse = p.EntityIdentifierCode == entityClearinghouse
					acks = addAcknowledgment(acks, ack)
				}
			}
		}
	}
	if len(acks) == 1 {
		acks[0].Raw = raw
	}
	return acks, nil
}

func (t ackTransaction) acknowledgments() []ClaimAcknowledgment {
	var submission []StatusMessage
	for _, r := range t.Receiver {
		submission = append(submission, messagesOf(r.Statuses, "")...)
	}
	var out []ClaimAcknowledgment
	for _, d := range t.Details {
		shared := slices.Clone(submission)
		for _, p := range d.Provider {
			shared = append(shared, messagesOf(p.Statuses, "")...)
		}
		for _, patient := range d.Patients {
			for _, c := range patient.Claims {
				out = append(out, ClaimAcknowledgment{PatientControlNumber: c.ClaimStatus.PatientAccountNumber,
					PayerClaimNumber: c.ClaimStatus.TradingPartnerClaimNo, Statuses: append(c.statuses(), shared...)})
			}
		}
	}
	return out
}

// addAcknowledgment joins what a report says of one claim in several places.
func addAcknowledgment(acks []ClaimAcknowledgment, ack ClaimAcknowledgment) []ClaimAcknowledgment {
	at := slices.IndexFunc(acks, func(a ClaimAcknowledgment) bool { return a.PatientControlNumber == ack.PatientControlNumber })
	if at < 0 {
		return append(acks, ack)
	}
	acks[at].Statuses = append(acks[at].Statuses, ack.Statuses...)
	acks[at].PayerClaimNumber = cmp.Or(ack.PayerClaimNumber, acks[at].PayerClaimNumber)
	return acks
}

type adjustmentJSON struct {
	Group   string `json:"claimAdjustmentGroupCode"`
	Reason1 string `json:"adjustmentReasonCode1"`
	Amount1 cents  `json:"adjustmentAmount1"`
	Reason2 string `json:"adjustmentReasonCode2"`
	Amount2 cents  `json:"adjustmentAmount2"`
	Reason3 string `json:"adjustmentReasonCode3"`
	Amount3 cents  `json:"adjustmentAmount3"`
	Reason4 string `json:"adjustmentReasonCode4"`
	Amount4 cents  `json:"adjustmentAmount4"`
	Reason5 string `json:"adjustmentReasonCode5"`
	Amount5 cents  `json:"adjustmentAmount5"`
	Reason6 string `json:"adjustmentReasonCode6"`
	Amount6 cents  `json:"adjustmentAmount6"`
}

func adjustments(in []adjustmentJSON) []Adjustment {
	var out []Adjustment
	for _, a := range in {
		for i, one := range []struct {
			reason string
			amount cents
		}{{a.Reason1, a.Amount1}, {a.Reason2, a.Amount2}, {a.Reason3, a.Amount3}, {a.Reason4, a.Amount4}, {a.Reason5, a.Amount5}, {a.Reason6, a.Amount6}} {
			if i == 0 || one.reason != "" {
				out = append(out, Adjustment{GroupCode: a.Group, ReasonCode: one.reason, AmountCents: int64(one.amount)})
			}
		}
	}
	return out
}

// RetrieveRemittance reads a payer's remittance report.
func (s *Stedi) RetrieveRemittance(ctx context.Context, transactionID string) (Remittance, error) {
	var raw []byte
	endpoint := s.Healthcare + "/2024-04-01/change/medicalnetwork/reports/v2/" + url.PathEscape(transactionID) + "/835"
	if err := s.do(ctx, request{method: http.MethodGet, url: endpoint}, &raw); err != nil {
		return Remittance{}, err
	}
	var resp struct {
		Transactions []struct {
			Payer struct {
				Name string `json:"name"`
			} `json:"payer"`
			Reassociation struct {
				Trace string `json:"checkOrEFTTraceNumber"`
			} `json:"paymentAndRemitReassociationDetails"`
			Financial struct {
				Effective string `json:"checkIssueOrEFTEffectiveDate"`
			} `json:"financialInformation"`
			DetailInfo []struct {
				PaymentInfo []struct {
					ClaimPaymentInfo struct {
						PatientControlNumber string `json:"patientControlNumber"`
						PayerClaimControl    string `json:"payerClaimControlNumber"`
						Status               string `json:"claimStatusCode"`
						Paid                 cents  `json:"claimPaymentAmount"`
					} `json:"claimPaymentInfo"`
					ClaimAdjustments []adjustmentJSON `json:"claimAdjustments"`
					ServiceLines     []struct {
						ControlNumber string `json:"lineItemControlNumber"`
						Payment       struct {
							Paid cents `json:"lineItemProviderPaymentAmount"`
						} `json:"servicePaymentInformation"`
						Amounts struct {
							Allowed *cents `json:"allowedActual"`
						} `json:"serviceSupplementalAmounts"`
						Adjustments []adjustmentJSON `json:"serviceAdjustments"`
						Remarks     []struct {
							Code string `json:"remarkCode"`
						} `json:"healthCareCheckRemarkCodes"`
					} `json:"serviceLines"`
				} `json:"paymentInfo"`
			} `json:"detailInfo"`
		} `json:"transactions"`
	}
	if err := json.Unmarshal(raw, &resp); err != nil {
		return Remittance{}, &Error{Kind: Unavailable, Message: msgNotJSON}
	}
	out := Remittance{Raw: raw}
	for _, t := range resp.Transactions {
		out.TraceNumber = t.Reassociation.Trace
		out.PayerName = t.Payer.Name
		out.PaidOn = stediDate(t.Financial.Effective)
		for _, d := range t.DetailInfo {
			for _, p := range d.PaymentInfo {
				claim := RemittedClaim{
					PatientControlNumber: p.ClaimPaymentInfo.PatientControlNumber, PayerClaimNumber: p.ClaimPaymentInfo.PayerClaimControl,
					StatusCode: p.ClaimPaymentInfo.Status, PaidCents: int64(p.ClaimPaymentInfo.Paid), Adjustments: adjustments(p.ClaimAdjustments),
				}
				for _, l := range p.ServiceLines {
					line := RemittedLine{ControlNumber: l.ControlNumber, PaidCents: int64(l.Payment.Paid), AllowedCents: (*int64)(l.Amounts.Allowed), Adjustments: adjustments(l.Adjustments)}
					for _, r := range l.Remarks {
						line.RemarkCodes = append(line.RemarkCodes, r.Code)
					}
					claim.Lines = append(claim.Lines, line)
				}
				out.Claims = append(out.Claims, claim)
			}
		}
	}
	return out, nil
}

// VerifyWebhook verifies a delivery as Stedi's event destinations sign it.
func (*Stedi) VerifyWebhook(header http.Header, body []byte, secret string, now time.Time) (Event, error) {
	return VerifyEvent(header, body, secret, now)
}
