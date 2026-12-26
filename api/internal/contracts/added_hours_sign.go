package contracts

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net/http"
	"reflect"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clientip"
	"doula-cloud/api/internal/money"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/storedobject"

	"github.com/google/uuid"
)

// addedHoursConsentLine is the checkbox the Client checks to agree to added
// hours, word for word: ADDED_HOURS_CONSENT_LABEL in
// app/src/lib/clientRegister.ts, which TestConsentLines_AreTheFormsCheckboxes
// holds this to.
const addedHoursConsentLine = "I agree to these hours and this price, and I am signing electronically"

// addedCareConsentLine is the same checkbox where care was added at one price:
// ADDED_CARE_CONSENT_LABEL.
const addedCareConsentLine = "I agree to this care and this price, and I am signing electronically"

// SignAddedHoursRequest is what the Client supplies to agree to added hours:
// what SignContractRequest carries, naming the hours the page showed. They
// never change once added, so their id is all a signature has to name.
type SignAddedHoursRequest struct {
	FullLegalName string `json:"fullLegalName"`
	Attestation   bool   `json:"attestation"`
	AddedHoursID  string `json:"addedHoursId"`
}

// MsgHoursChanged is what a Client meets when the hours the page showed are
// no longer waiting: withdrawn, agreed to already, or replaced by others.
const MsgHoursChanged = "This changed since you opened the page. Read it again before you agree."

// whatIsAdded are the lines that say what is added, and not what it costs.
func whatIsAdded(a AddedHours, withRates bool) []carehours.Term {
	if a.Description != "" {
		return []carehours.Term{{Label: "What's added", Value: a.Description}}
	}
	return a.hours().AddedTerms(withRates)
}

// addedHoursTerms are the rows a Client reads and the signed record prints.
func addedHoursTerms(a AddedHours) []carehours.Term {
	price := "Price of these hours"
	if a.Description != "" {
		price = "Price of this care"
	}
	return append(whatIsAdded(a, true),
		carehours.Term{Label: price, Value: money.Dollars(*a.AmountCents)},
		carehours.Term{Label: "Your contract price before", Value: money.Dollars(*a.ContractAmountBeforeCents)},
		carehours.Term{Label: "Your new contract price", Value: money.Dollars(*a.ContractAmountAfterCents)})
}

func addedHoursLines(a AddedHours) []string {
	var lines []string
	for _, term := range a.Terms {
		lines = append(lines, term.Label+": "+term.Value)
	}
	return lines
}

// ClientPostSignAddedHoursHandler is the Client agreeing to added hours, by
// the path a Contract is signed: the typed name, the consent, the server's own
// instant, the caller's address, and a stored document. The signature and the
// Contract's new price are one write, in client_agree_added_hours. The
// Contract's own Signed PDF is not touched. Must be mounted behind
// clientauth.Middleware.
func ClientPostSignAddedHoursHandler(store objectstore.ObjectStore) apierr.Endpoint[ContractResponse] {
	return clientauth.HandlerOf(func(w apierr.Reply[ContractResponse], r *http.Request, c clientauth.Call) {
		var req SignAddedHoursRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if !requireSigner(w, &req.FullLegalName, req.Attestation) {
			return
		}
		if uuid.Validate(req.AddedHoursID) != nil {
			apierr.WriteError(w, MsgHoursChanged, http.StatusBadRequest)
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(), `SELECT client_hold_added_hours($1)`, req.AddedHoursID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		ct, ok := requireContract(w, r, c.Tx, c.EngagementID)
		if !ok {
			return
		}
		out := shownToClient(c.EngagementID, ct)
		added, err := listAddedHours(r.Context(), c.Tx, c.EngagementID, true)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		asked, waits := hoursAskedFor(added, req.AddedHoursID)
		if !waits || ct.Status != StatusSigned {
			out.AddedHours = added
			apierr.WriteJSON(w, http.StatusConflict, ContractChangedResponse{
				Code: apierr.CodeContractChanged, Message: MsgHoursChanged, Conflict: out,
			})
			return
		}

		if err := signAddedHours(r, c, store, ct, asked, req.FullLegalName); err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if ct, ok = requireContract(w, r, c.Tx, c.EngagementID); !ok {
			// coverage:ignore reason: the Contract was read above, in this transaction
			return
		}
		writeClientContract(w, r, c.Tx, http.StatusOK, shownToClient(c.EngagementID, ct))
	}).Also(reflect.TypeFor[ContractChangedResponse]())
}

func hoursAskedFor(added []AddedHours, id string) (AddedHours, bool) {
	for _, a := range added {
		if a.ID == id && a.State == AddedHoursWaiting {
			return a, true
		}
	}
	return AddedHours{}, false
}

func signAddedHours(r *http.Request, c clientauth.Call, store objectstore.ObjectStore, ct contractRow, asked AddedHours, fullLegalName string) error {
	ctx := r.Context()
	signer, err := loadSigningEngagement(ctx, c.Tx, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- clientauth.Middleware has already resolved this Engagement on this c.Tx
		return err
	}
	var contractSignedAt time.Time
	if err := c.Tx.QueryRowContext(ctx, `SELECT signed_at FROM contracts WHERE id = $1`, ct.ID).Scan(&contractSignedAt); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- the Contract was read as signed on this tx
		return fmt.Errorf("contracts: read contract's signing time: %w", err)
	}
	signedAt := signingInstant(ctx)
	title, consent := "Hours added to a contract", addedHoursConsentLine
	if asked.Description != "" {
		title, consent = "Care added to a contract", addedCareConsentLine
	}
	pdf, err := renderSignedPDF(signer.signature(ct.Version, fullLegalName, signedAt, consent),
		printLines([]string{
			title,
			"Practice: " + signer.practiceName,
			"Contract signed on: " + contractSignedAt.In(signer.zone).Format(signedOnLayout), //nolint:forbidigo // the signed PDF prints the clock time
		}),
		printLines(addedHoursLines(asked)))
	if err != nil {
		// coverage:ignore reason: renderSignedPDF only fails on an internal fpdf encoding error, not exercised by unit tests
		return err
	}
	objectPath, err := putSignedPDF(ctx, c, store, ct.ID, pdf)
	if err != nil {
		return err
	}
	if _, err := c.Tx.ExecContext(ctx, `SELECT client_agree_added_hours($1, $2, true, $3, $4, $5)`,
		asked.ID, fullLegalName, signedAt, clientip.From(r), objectPath); err != nil {
		storedobject.Discard(ctx, c.Tx, store, objectPath)
		return fmt.Errorf("contracts: agree added hours: %w", err)
	}
	if err := recordAddedHours(ctx, c.Tx, signer.practiceID, c.EngagementID, ct.ID, activity.ClientActor(signer.clientID), activity.ActionContractHoursAgreed, asked.hours()); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		storedobject.Discard(ctx, c.Tx, store, objectPath)
		return err
	}
	return nil
}

// GetSignedAddedHoursPDFHandler streams the signed record of one addition to
// Staff, under GetSignedContractPDFHandler's rule: it is all money, so no
// contractor reads it.
func GetSignedAddedHoursPDFHandler(store objectstore.ObjectStore) apierr.Endpoint[apierr.Blob] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.Blob], r *http.Request, c staffauth.Call) {
		serveAddedHoursPDF(w, r, c.Tx, store, c.EngagementID)
	}, staffauth.Engagement(), staffauth.NotAmbientContractor())
}

// ClientGetSignedAddedHoursPDFHandler is the Client's own copy. Must be
// mounted behind clientauth.Middleware.
func ClientGetSignedAddedHoursPDFHandler(store objectstore.ObjectStore) apierr.Endpoint[apierr.Blob] {
	return clientauth.HandlerOf(func(w apierr.Reply[apierr.Blob], r *http.Request, c clientauth.Call) {
		serveAddedHoursPDF(w, r, c.Tx, store, c.EngagementID)
	})
}

func serveAddedHoursPDF(w http.ResponseWriter, r *http.Request, tx *sql.Tx, store objectstore.ObjectStore, engagementID string) {
	id := r.PathValue("addedHoursId")
	if uuid.Validate(id) != nil {
		apierr.WriteError(w, msgNoSuchHours, http.StatusBadRequest)
		return
	}
	objectPath, err := addedHoursPDFPath(r.Context(), tx, engagementID, id)
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, msgNoSuchHours, http.StatusNotFound)
		return
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	streamPDF(w, r, store, objectPath, "added-hours.pdf")
}

func addedHoursPDFPath(ctx context.Context, tx *sql.Tx, engagementID, id string) (string, error) {
	var objectPath string
	if err := tx.QueryRowContext(ctx,
		`SELECT signed_pdf_object_path FROM contract_added_hours WHERE id = $1 AND engagement_id = $2 AND state = 'agreed'`, id, engagementID,
	).Scan(&objectPath); err != nil {
		return "", fmt.Errorf("contracts: read added hours' signed pdf: %w", err)
	}
	return objectPath, nil
}

// streamPDF answers with one stored signed document.
func streamPDF(w http.ResponseWriter, r *http.Request, store objectstore.ObjectStore, objectPath, filename string) {
	obj, err := store.Get(r.Context(), objectPath)
	switch {
	case errors.Is(err, objectstore.ErrNotFound):
		apierr.WriteError(w, "The signed copy can't be found", http.StatusNotFound)
		return
	case err != nil:
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	defer func() { _ = obj.Close() }()

	w.Header().Set("Content-Type", contentTypePDF)
	w.Header().Set("Content-Disposition", "inline; filename=\""+filename+"\"")
	_, _ = io.Copy(w, obj)
}
