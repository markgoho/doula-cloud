// Package apierr is the one place docs/api-design.md section 7's
// structured error shape is written from. #529 replaces six independent
// reinventions of the same {code, message, details} envelope
// (portalinvite, payments, contracts, website, ratelimit, each with its
// own writeAPIError) and several hundred handlers that wrote a bare
// string via http.Error -- every one of those call sites now calls
// Write or WriteError here instead.
package apierr

import (
	"bytes"
	"encoding/json/v2"
	"errors"
	"io"
	"net/http"
)

// Code is a machine-readable APIError.Code value, drawn from the
// enumerated set below rather than invented per call site.
type Code string

// The codes section 7 names, plus CodePayloadTooLarge and
// CodePaymentRequired -- added because a call site already returned 413
// and 402 respectively and neither status fits any of section 7's
// original eight.
const (
	CodeInvalidArgument    Code = "INVALID_ARGUMENT"
	CodeUnauthorized       Code = "UNAUTHORIZED"
	CodeForbidden          Code = "FORBIDDEN"
	CodeNotFound           Code = "NOT_FOUND"
	CodeConflict           Code = "CONFLICT"
	CodeFailedPrecondition Code = "FAILED_PRECONDITION"
	CodeRateLimited        Code = "RATE_LIMITED"
	CodeInternal           Code = "INTERNAL_ERROR"
	CodePayloadTooLarge    Code = "PAYLOAD_TOO_LARGE"
	CodePaymentRequired    Code = "PAYMENT_REQUIRED"
	// CodeSessionEvictionUnconfirmed is #610's press-through: the caller
	// holds a live session in the other population, minting would end it,
	// and the same request repeated with X-Confirmed goes through. Its
	// own code rather than CodeFailedPrecondition, which three unrelated
	// 409s already carry (payments/connect, client/erase): the frontend
	// switches on this one to render a warning with a confirm button
	// instead of an error, and matching a code three refusals share would
	// make any of them look like a press-through.
	CodeSessionEvictionUnconfirmed Code = "SESSION_EVICTION_UNCONFIRMED"
	// CodeMFARequired is #606's Practice-scoped boundary refusal: a live,
	// valid session that may not enter this Practice without a second
	// factor. Its own code, not CodeForbidden, so the app's credentialed
	// fetch can route into enrollment rather than treating this as an
	// ended session (#606's AC: "distinguishable from an ended session
	// ... does not send the browser to the login screen"). #842 moves it
	// here from staffauth's own local APIError copy.
	CodeMFARequired Code = "MFA_REQUIRED"
	// CodeSecondFactorRequired is #1532's refusal of one act, not of a
	// Practice: the caller may be inside this Practice, and this one act
	// -- the archive, starting Practice deletion, erasing a Client,
	// vouching for a Staff member, turning on "require MFA for all
	// staff" -- needs a second factor she does not have (ADR-0026's
	// amendment for #1492). staffauth's act seam writes it. Its own code,
	// not CodeMFARequired: that one means "this Practice's door is shut
	// to you", and the app answers it by sending her to enrollment from
	// wherever she was; this one leaves her on the screen she is on,
	// which already told her the act needs a second factor.
	CodeSecondFactorRequired Code = "SECOND_FACTOR_REQUIRED"
	// CodePracticePendingDeletion is #871's Practice-scoped boundary
	// refusal: a live, valid session, and a Practice whose deletion is
	// pending. staffauth.Middleware writes it for every route under that
	// Practice except two: an Owner's own reach into
	// GET/DELETE .../deletion, and the plain identity read
	// GET .../session, open to every role. The app never actually
	// branches on this code -- .../session's own successful response now
	// carries a `pendingDeletion` flag instead, which
	// practices/[practiceId]/+layout.ts reads on every navigation to
	// route an Owner to the restore screen and everyone else to that
	// same screen's own locked notice. This code exists for the routes
	// still refused: it distinguishes "this Practice is locked" from an
	// ordinary CodeForbidden, the same reasoning CodeMFARequired's own
	// comment gives, for any caller (a stale tab, a direct API client)
	// that reaches one of them anyway.
	CodePracticePendingDeletion Code = "PRACTICE_PENDING_DELETION"
	// CodeBirthOutcomeFrozen is #293's press-through, the same shape
	// CodeSessionEvictionUnconfirmed names: the Engagement already
	// carries a birth outcome, ADR-0015 freezes it, and the same request
	// re-sent by a Practice Owner with correction: true goes through.
	// Nothing is written on the refusal. Its own code rather than the
	// generic CodeConflict, because the endpoint's other 409 -- a
	// correction offered where nothing is recorded -- is not
	// press-through at all, and a caller that told the two apart by
	// their prose would be doing what #692 forbids.
	CodeBirthOutcomeFrozen Code = "BIRTH_OUTCOME_FROZEN"
	// CodeBirthOutcomeRequired is #940's constraint said out loud: a
	// 'completed' Engagement carries a birth outcome
	// (engagements_completed_is_explained, 00094), and the two endpoints
	// that could otherwise break that rule say so by name rather than
	// letting the caller meet a raw constraint violation as a 500. The
	// status transition answers it when completion is asked for on a row
	// with no outcome; the birth-outcome endpoint answers it when a
	// correction would clear the outcome off a row already completed.
	// Nothing is written on either refusal, and neither is a
	// press-through: re-sending the same request changes nothing, which
	// is what makes this a different thing from CodeBirthOutcomeFrozen.
	//
	// Its own code rather than the generic CodeConflict, because both
	// endpoints already answer some *other* 409 -- the frozen
	// press-through, and a correction offered where nothing is recorded
	// -- and a caller that told them apart by their prose would be doing
	// what #692 forbids. No screen branches on it today: the app shows
	// the BFF's own sentence in the completion form's error summary,
	// since the control that answers it is a section of the same page
	// rather than a field of that form. The code exists so a caller can
	// branch, the same reasoning CodePracticePendingDeletion records.
	CodeBirthOutcomeRequired Code = "BIRTH_OUTCOME_REQUIRED"
	// CodeSameBirth is an ask for new care for a birth the Client already has
	// care for (ADR-0090). The body names that Engagement.
	CodeSameBirth Code = "SAME_BIRTH"
	// CodeDueDateTooFar is a due date more than 56 days from the first the
	// Engagement held (#4318). An Owner or Admin sends it again with
	// override set.
	CodeDueDateTooFar Code = "DUE_DATE_TOO_FAR"
	// CodePortalAccessWouldEnd is a Client save that turns the record into
	// somebody else's (#4318); sending endPortalAccess confirms it.
	CodePortalAccessWouldEnd Code = "PORTAL_ACCESS_WOULD_END"
	// CodeOfferCodeExhausted is #846's own 429: the pre-account Offer
	// read has spent all of maxAccessCodeAttempts' guesses against one
	// Offer's six-digit code (00041), and the Offer stays shut until the
	// Practice sends it again. The other 429 on that same route is
	// ratelimit.Wrap's per-Offer cap, which is CodeRateLimited and means
	// the opposite thing -- wait, and the same request works later. A
	// caller that told those two apart by their prose, or by a
	// Retry-After header only one of them carries, would be doing what
	// #692 forbids, so the permanent one gets its own code.
	CodeOfferCodeExhausted Code = "OFFER_CODE_EXHAUSTED"
	// CodeSignupNotOpen is #1790's signup refusal: until the founder opens
	// the signup gate, only an address on the signup allowlist may create a
	// Practice, and this one is not on it. Its own code rather than
	// CodeForbidden, because nothing about a role is refused here, and the
	// signup screen answers it with a screen of its own -- DoulaCloud
	// opens in January 2027, and the waitlist -- rather than with an error
	// beside a field. Nothing is written on the refusal.
	CodeSignupNotOpen Code = "SIGNUP_NOT_OPEN"
	// CodeTermsAgreementRequired is #1549's Practice-scoped boundary
	// refusal (ADR-0053): a material version of the Terms of Service or
	// the Privacy Policy has started, and no Owner of this Practice has
	// agreed to it yet. Only an Owner meets it, and never on the session
	// read, export or deletion. Its own code, so the app sends her to the
	// one screen where she agrees, rather than reading it as a role
	// refusal or a stale Membership.
	CodeTermsAgreementRequired Code = "TERMS_AGREEMENT_REQUIRED"
	// CodeExportRequired is #1462's refusal to start a Practice Deletion with
	// no archive that holds everything there is now (ADR-0031). Its own code,
	// so the app links to the download, where the unsettled-Invoice refusal
	// beside it links to Invoices.
	CodeExportRequired Code = "EXPORT_REQUIRED"
	// CodeCardPaymentsNotSetUp is the portal pay-secret refusal for a
	// Practice whose Stripe account is not connected or cannot take a
	// card yet (#2039). Its own code, not CodeFailedPrecondition, which
	// the same route's by-hand and not-open refusals carry: the Invoice
	// page states this one to the Client as a fact about the Practice,
	// with a way to pay another way, and shows the others as errors
	// (govuk-alignment.md's rule-5 row, "Distinguish missing setup from a
	// permission refusal"). Telling them apart by their prose is what
	// #692 forbids.
	CodeCardPaymentsNotSetUp Code = "CARD_PAYMENTS_NOT_SET_UP"
	// CodeAttachmentEnded is #2270's 410 on an Engagement read: the
	// contractor asking held a granted Attachment on it, and it has
	// ended, so her reach is gone. Its own code, so the app says the work
	// ended in place of "Page not found". A person who was never on it
	// still gets the plain 404.
	CodeAttachmentEnded Code = "ATTACHMENT_ENDED"
	// CodePortalAccessAlreadyHere is #2279's 409 on a portal invite
	// accept: the Portal Account the invited address signs in with
	// already reaches another Client at this Practice (ADR-0015). Its own
	// code, so the accept page offers the way on to her care in place of
	// a Continue that can only be refused again.
	CodePortalAccessAlreadyHere Code = "PORTAL_ACCESS_ALREADY_HERE"
	// CodeLinkUnusable is #2695's refusal of an emailed link or invite
	// token that is expired, already spent, revoked or unknown: nothing
	// the person types can make it work, so the page swaps the form for
	// a way to ask for a new one. Its own code, not CodeInvalidArgument,
	// which the same endpoints use for a refusal the person can fix (a
	// common password) -- the app tells them apart by this code, never by
	// the status or the message.
	CodeLinkUnusable Code = "LINK_UNUSABLE"
	// CodeClaimsAgreementRequired is #3465's refusal of an eligibility
	// check, a Payer enrollment request or a claim submission before an
	// Owner has accepted the business associate agreement, and of a
	// Payer enrollment request after the Owner withdrew the consent for
	// the clearinghouse to sign. A 409, a missing setup rather than a
	// role refusal: any Staff member who meets it is told to ask an
	// Owner to open Billing setup, and an Owner is sent there.
	CodeClaimsAgreementRequired Code = "CLAIMS_AGREEMENT_REQUIRED"
	// CodeMedicaidInvoiceRefused is #3478's refusal of an Invoice on an
	// Engagement with a Medicaid Payer: a Client may be charged only the
	// patient responsibility the payer states, nothing under Medicaid
	// (42 CFR 447.15). A 409, a state of the Engagement; an Owner or an
	// Admin can answer it by naming a service the program does not cover.
	CodeMedicaidInvoiceRefused Code = "MEDICAID_INVOICE_REFUSED"
	// CodeMedicaidBillingOff is #4608's 409 on every write that reaches a
	// payer or the clearinghouse while the Practice's Medicaid billing Flag
	// is off. Nothing is written.
	CodeMedicaidBillingOff Code = "MEDICAID_BILLING_OFF"
	// CodeVisitRequestNotWaiting is #3685's 409 on an act on a Visit
	// Request that is no longer waiting: a Staff member answering or
	// closing it after someone else did, or the Client changing or
	// canceling it after a Visit was added. Its own code, so a screen says
	// it was answered and drops the card or the form in place of a generic
	// conflict, never by reading the message.
	CodeVisitRequestNotWaiting Code = "VISIT_REQUEST_NOT_WAITING"
	// CodeVisitOverlap is #3935's press-through 409: the Doula already has a
	// Visit during this one, nothing is saved, and the same request with
	// allowOverlap goes through.
	CodeVisitOverlap Code = "VISIT_OVERLAP"
	// CodeChangedSince is #1933's 409 on a change that was made with no signal
	// and meets a later one to the same field. Nothing is saved, and the person
	// picks which of the two stands.
	CodeChangedSince Code = "CHANGED_SINCE"
	// CodeAlreadyInAPractice is #3404's 409 on POST /api/staff/practice:
	// the signed-in identity's Practices are not the number the form was
	// opened on (#4864), as when an earlier press did work. Its own code, so
	// the signup screen offers the way to them in place of a button that can
	// only be refused again.
	CodeAlreadyInAPractice Code = "ALREADY_IN_A_PRACTICE"
	// CodeCursorInURL is #4011's 400 on a list GET that carries a cursor
	// which can hold a person's data. The cursor goes in the body of the
	// list's POST, because a URL is written to the request log.
	CodeCursorInURL Code = "CURSOR_IN_URL"
	// CodeIdempotencyKeyReused is #4179's 409 on a request whose
	// Idempotency-Key already belongs to a different request. Nothing ran.
	CodeIdempotencyKeyReused Code = "IDEMPOTENCY_KEY_REUSED"
	// CodeIdempotencyKeyInFlight is #4198's 409 on a duplicate of a request
	// that is still running. It carries Retry-After, and the caller sends
	// the same key again.
	CodeIdempotencyKeyInFlight Code = "IDEMPOTENCY_KEY_IN_FLIGHT"
	// CodeContractChanged is #4240's 409 on a Client's signature that names
	// another version of the Contract than the current one. Nothing is stored,
	// and the body's conflict is the Contract to read again. Its own code,
	// because the same route's other 409 is a Contract no longer waiting for a
	// signature.
	CodeContractChanged Code = "CONTRACT_CHANGED"
	// CodeInvoicesChanged is #4433's 409 on voiding a Contract with Invoices
	// that can no longer all be voided. Nothing is voided, and the body's
	// conflict is each one that changed and the Invoices open now. Its own
	// code, because the route's other 409 is a Contract that is not signed.
	CodeInvoicesChanged Code = "INVOICES_CHANGED"
	// CodeOfferStillOpen is #4124's 409 on taking the Doula role, the
	// Membership or the Invitation away from someone who holds an open Offer.
	// Nothing is changed, and the body's conflict is the Offers to withdraw
	// first. Its own code, because each of those routes has another 409.
	CodeOfferStillOpen Code = "OFFER_STILL_OPEN"
	// CodeDoulaRoleRequired is #4124's 409 on accepting an Offer without the
	// Doula role. A 409 and not a 403: the person may read and decline the
	// Offer, and an Owner or an Admin can give the role back.
	CodeDoulaRoleRequired Code = "DOULA_ROLE_REQUIRED"
	// CodeEmailNotVerified is #4319's 409 on starting or approving a
	// Practice's first Engagement while the approver's address is not
	// verified. Nothing is written, and the screen offers the link again.
	CodeEmailNotVerified Code = "EMAIL_NOT_VERIFIED"
	// CodeCreditDisputeOpen is #4320's 409 on starting or approving an
	// Engagement while a Credit purchase is in dispute. Nothing is written.
	CodeCreditDisputeOpen Code = "CREDIT_DISPUTE_OPEN"
	// CodeHoursChanged is #4285's 409 on an Invoice filled in from hours that
	// are no longer the ones on the screen. Nothing is written, and the screen
	// reads the hours again.
	CodeHoursChanged Code = "HOURS_CHANGED"
)

// ForbiddenCodes is the recorded set of reason codes a 403 may carry
// (#918), and the reason the app's error page can tell one 403 from
// another at all.
//
// Before this set existed, 403 was the only signal a refusal carried
// across the wire, so the error page asserted the one cause a status
// code cannot actually name -- "your role does not have permission" --
// for every 403 alike, including two that are not about a role at all.
// Six codes, one per kind of thing a reader can do about it:
//
//   - CodeForbidden -- a role refusal. CodeForStatus hands this to every
//     403 that names no more specific reason, so it is also the default,
//     and the app reads an absent or unrecognized code the same way.
//   - CodePracticePendingDeletion -- a Practice-level condition. Nothing
//     about the reader; a different Practice-level fact has to change.
//   - CodeMFARequired -- a step the reader can take. Trying again does
//     nothing, but enrolling a second factor and then trying again does.
//   - CodeSecondFactorRequired -- the same step, asked of one act rather
//     than of the whole Practice (#1532). The reader is inside the
//     Practice; only this act waits for the second factor.
//   - CodeSignupNotOpen -- a date the reader waits for (#1790). Signup
//     refuses an address the founder has not let onto the signup allowlist. The
//     signup screen answers it with a screen of its own, so the error
//     page has no state for it and never meets it.
//   - CodeTermsAgreementRequired -- a step only an Owner can take
//     (#1549). A material change to the Terms or the Privacy Policy has
//     started; pressing Agree and continue on its screen opens the
//     Practice to her again. The app sends her to that screen, so the
//     error page has no state for it.
//
// A seventh kind of 403 needs a seventh code here and, if the error page
// can meet it, a state there too, not another shade of the role-refusal
// copy.
// TestEveryForbiddenWriteCarriesARecordedCode holds the set closed: a
// literal http.StatusForbidden paired with a code outside it -- in an
// apierr.Write call or in a refusal struct literal -- fails the build.
var ForbiddenCodes = map[Code]bool{
	CodeForbidden:               true,
	CodePracticePendingDeletion: true,
	CodeMFARequired:             true,
	CodeSecondFactorRequired:    true,
	CodeSignupNotOpen:           true,
	CodeTermsAgreementRequired:  true,
}

// APIError is docs/api-design.md section 7's structured error shape.
//
// Code is the enumerated Code type, not a bare string: #811 retyped it so
// a reader compares against the constants above directly rather than
// writing string(CodeConflict) at every assertion, and so a code that
// travels between packages stays typed instead of decaying to a string
// on the way. It does not stop a bare literal being compared against --
// an untyped string constant still converts -- so the enumeration is a
// convenience for readers, not a closed set the compiler enforces.
// Code's underlying type is string, so the JSON is unchanged either way
// -- see TestAPIError_CodeSerializesAsAPlainJSONString, which holds that.
type APIError struct {
	Code    Code              `json:"code"`
	Message string            `json:"message"`
	Details map[string]string `json:"details,omitempty"`
	// Reason tells apart refusals that share one Code, for a program and
	// never for a person. Today only a 429 carries one: the limit reached.
	Reason string `json:"reason,omitempty"`
}

// MsgInternalError is the body a caller sees for a failure that carries no
// more specific detail -- a DB error, an encoding error, anything the
// caller can't act on. #842 collapses thirteen per-package copies of this
// same literal (staffauth, clientauth, session, contracts, portalinvite,
// sitebuild, outbox, website, sessionmint, idempotency, ratelimit,
// sessionevict, authn) into this one, since every copy already agreed on
// the wording.
const MsgInternalError = "internal error"

// MaxRequestBodyBytes bounds how much of a request body DecodeJSON reads
// before giving up, via http.MaxBytesReader. #842 picks 1 MiB: it's what
// every already-guarded site (payments/billing webhook verification,
// portalinvite's Mailgun webhook) agreed on before this package existed,
// and no plain JSON decode site needs more -- the one body that
// legitimately runs larger, message's attachment upload, is multipart
// and bypasses DecodeJSON entirely (see its own package for why).
const MaxRequestBodyBytes = 1 << 20 // 1 MiB

// MaxFormBodyBytes is the largest multipart form a Message takes: one file of
// MaxFormFileBytes and 64 KiB of form around it. The idempotency layer reads a
// keyed form before the handler does, so the two must share this limit (#4199).
const (
	MaxFormFileBytes = 10 << 20
	MaxFormBodyBytes = MaxFormFileBytes + 64<<10
)

// WriteJSON sends status with body v as JSON, the one success-body writer
// for every handler in api/internal -- the counterpart Write is for a
// refusal. #842 replaces four packages' own writeJSON (engagementrequest,
// offer, payments/invoice, website), each identical but for whether it
// also tried, uselessly, to answer an encode failure with a second
// response after the header was already sent.
func WriteJSON(w http.ResponseWriter, status int, v any) {
	checkBody(w, v)
	writeJSON(w, status, v)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	body, err := json.Marshal(v, json.Deterministic(true))
	if err != nil {
		// coverage:ignore reason: response encoding failure, not exercised by unit tests
		return
	}
	_, _ = w.Write(append(body, '\n'))
}

// Write sends status with body {code, message, details} as JSON. details
// is nil for the large majority of call sites, which have nothing
// field-specific to say; #529 does not build new plumbing to populate it
// everywhere, only where a caller already has field-level information on
// hand.
func Write(w http.ResponseWriter, status int, code Code, message string, details map[string]string) {
	writeJSON(w, status, APIError{Code: code, Message: message, Details: details})
}

// WriteRateLimited is the 429 a rate limit answers with. reason names the
// limit that was reached (#4571).
func WriteRateLimited(w http.ResponseWriter, message, reason string) {
	writeJSON(w, http.StatusTooManyRequests, APIError{Code: CodeRateLimited, Message: message, Reason: reason})
}

// WriteFieldError is Write for a refusal about exactly one field: field is
// the request DTO's own JSON name (docs/api-design.md section 7 rule 4),
// and message is written once -- it becomes both the summary Message and
// the single entry of Details, rather than a caller spelling the same
// string out twice for Write's own message and details arguments. #1188
// collapses the ten call sites across api/internal that had drifted into
// that duplication (payments/manual_payment.go's four, plus one each in
// contracts/voidrequest.go x2, portalinvite/invite.go, staffauth/invite.go
// and clientauth/addresschange.go x2) onto this.
//
// A site whose summary sentence and field-level sentence genuinely
// differ -- manual_payment.go's own "note is required" vs "note is
// needed" is one -- stays on Write directly; WriteFieldError only ever
// has the one string to give both jobs.
//
// detailswording_test.go's TestDetailsWording reads message here the
// same way it reads a details map's value elsewhere: a call site that
// moves onto WriteFieldError does not go dark to that gate.
func WriteFieldError(w http.ResponseWriter, status int, code Code, field, message string) {
	msg, details := FieldDetails(field, message)
	Write(w, status, code, msg, details)
}

// FieldDetails is WriteFieldError's own "message written once" step,
// pulled out for a caller that has to return the (message, details) pair
// to a shared Write call site rather than call Write itself. offer's
// resolveTarget is that case (#1298): its two suppressed-address
// branches sit behind create.go's one generic apierr.Write(status, code,
// msg, details) call, which also has to carry a role-refusal and an
// internal-error branch that both pass nil details, so resolveTarget's
// return shape can't move onto WriteFieldError wholesale. Routing
// through FieldDetails instead of building the map by hand keeps message
// written once for those branches too, the same guarantee WriteFieldError
// gives a caller that can call it directly.
func FieldDetails(field, message string) (string, map[string]string) {
	return message, map[string]string{field: message}
}

// DecodeJSON decodes r.Body into v, first wrapping it in
// http.MaxBytesReader(w, r.Body, MaxRequestBodyBytes) so an oversized
// body can't be read at all. A body over the cap gets its own refusal
// (413, CodePayloadTooLarge) rather than being folded into the generic
// 400 -- message/create.go's multipart path already drew this line for
// the same *http.MaxBytesError, and the app can only tell "too much" from
// "garbage" if the two arrive under different codes. Any other decode
// failure (malformed JSON, wrong shape) writes the section 7 refusal
// (400, "We couldn't read this request" -- the one message every site that
// hand-wrote this already agreed on). Either way it returns false; the
// caller's only remaining job is to return when DecodeJSON does.
func DecodeJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	return decodeJSON(w, r, v, false)
}

// DecodeJSONOptional is DecodeJSON for a write whose body itself is
// optional -- visit.CreateHandler's own case (#250): a Visit may be
// created with no scheduled instant at all, and that request has always
// sent no body, so demanding one now would break every caller that still
// sends none. An empty body (io.EOF on the first token) leaves v at its
// zero value and reports success; any other decode failure -- a
// malformed body, one that trips the 1 MiB cap -- refuses exactly the
// way DecodeJSON does, since a body that *was* sent is still held to the
// same shape.
func DecodeJSONOptional(w http.ResponseWriter, r *http.Request, v any) bool {
	return decodeJSON(w, r, v, true)
}

// decodeJSON is the one place the two public decoders' shared body lives,
// so DecodeJSONOptional's empty-body allowance can't drift from
// DecodeJSON's own decode/error handling by being a second hand-copy of
// it.
func decodeJSON(w http.ResponseWriter, r *http.Request, v any, allowEmpty bool) bool {
	r.Body = http.MaxBytesReader(w, r.Body, MaxRequestBodyBytes)
	body, err := io.ReadAll(r.Body)
	if err == nil && allowEmpty && len(bytes.Trim(body, " \t\r\n")) == 0 {
		return true
	}
	if err == nil {
		err = json.Unmarshal(body, v)
	}
	if err != nil {
		if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
			Write(w, http.StatusRequestEntityTooLarge, CodePayloadTooLarge, "This is too large to send", nil)
			return false
		}
		WriteError(w, "We couldn't read this request", http.StatusBadRequest)
		return false
	}
	return true
}

// WriteError is Write with its code chosen from status via CodeForStatus,
// for the handlers that only ever decided a status and a message --
// http.Error's own two arguments, in http.Error's own order, so a call
// site converts by renaming the call rather than reordering it.
func WriteError(w http.ResponseWriter, message string, status int) {
	Write(w, status, CodeForStatus(status), message, nil)
}

// CodeForStatus is the default status-to-code mapping for a handler that
// has no more specific reason to choose one -- which is most handlers,
// since most only ever decided a status. A handler that already has a
// more specific code in mind (payments.connect's FAILED_PRECONDITION on a
// 409 that is not a resource conflict, say) calls Write directly instead
// of going through this default.
func CodeForStatus(status int) Code {
	switch status {
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		return CodeInvalidArgument
	case http.StatusUnauthorized:
		return CodeUnauthorized
	case http.StatusForbidden:
		return CodeForbidden
	case http.StatusNotFound:
		return CodeNotFound
	case http.StatusPaymentRequired:
		return CodePaymentRequired
	case http.StatusConflict:
		return CodeConflict
	case http.StatusRequestEntityTooLarge:
		return CodePayloadTooLarge
	case http.StatusTooManyRequests:
		return CodeRateLimited
	default:
		return CodeInternal
	}
}
