package contracts

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

// VoidContractRequest is the optional body of a Contract's void: the open
// Invoices to void with it. With none, every one stays owed.
type VoidContractRequest struct {
	InvoiceIDs []string `json:"invoiceIds,omitempty"`
}

// ContractInvoice is one Invoice as voiding its Contract shows it. One with a
// payment on its way cannot be voided.
type ContractInvoice struct {
	ID                string               `json:"id"`
	Reference         string               `json:"reference"`
	Status            invoicestatus.Status `json:"status"`
	AmountCents       int64                `json:"amountCents"`
	DueOn             string               `json:"dueOn"`
	PaymentProcessing bool                 `json:"paymentProcessing"`
}

// InvoicesChangedConflict is each chosen Invoice that can no longer be
// voided, as it stands now, and the Contract's open Invoices to choose from.
type InvoicesChangedConflict struct {
	Changed      []ContractInvoice `json:"changed"`
	OpenInvoices []ContractInvoice `json:"openInvoices"`
}

// InvoicesChangedResponse is the 409 for a void that names an Invoice paid,
// ended or being paid since the screen listed it (#4433). Nothing is voided.
type InvoicesChangedResponse struct {
	Code     apierr.Code             `json:"code"`
	Message  string                  `json:"message"`
	Conflict InvoicesChangedConflict `json:"conflict"`
}

const (
	msgInvoicesChanged    = "An Invoice you chose changed, so nothing was voided. Check the Invoices and try again."
	invoicesSavepoint     = `SAVEPOINT void_invoices`
	invoicesSavepointBack = `ROLLBACK TO SAVEPOINT void_invoices`
)

// MsgInvoiceNotOnContract refuses a void that names an Invoice of another
// Contract.
const MsgInvoiceNotOnContract = "Choose only Invoices on this Contract."

// InvoiceVoidRefusal is why no Invoice was voided: the chosen ones that
// changed, or, with none, the answer to write.
type InvoiceVoidRefusal struct {
	Changed []string
	Status  int
	Message string
}

// InvoiceVoider voids invoiceIDs, all on contractID, by the rule an
// Invoice's own Void has, locking them in the order given. payments has the
// one there is, and imports this package, so Mount is handed it. A refusal
// may have written: the caller rolls that back.
type InvoiceVoider func(ctx context.Context, c staffauth.Call, contractID string, invoiceIDs []string) (*InvoiceVoidRefusal, error)

// voidChosenInvoices voids the chosen Invoices of a Contract the caller has
// locked, or none of them. Middleware commits a refusal too, so whatever one
// wrote before it is taken back here.
func voidChosenInvoices(w http.ResponseWriter, r *http.Request, c staffauth.Call, contractID string, chosen []string, void InvoiceVoider) (ok bool) {
	if len(chosen) == 0 {
		return true
	}
	ids := make([]string, len(chosen))
	for i, raw := range chosen {
		id, err := uuid.Parse(raw)
		if err != nil {
			apierr.WriteError(w, MsgInvoiceNotOnContract, http.StatusBadRequest)
			return false
		}
		ids[i] = id.String()
	}
	slices.Sort(ids)
	ids = slices.Compact(ids)

	if _, err := c.Tx.ExecContext(r.Context(), invoicesSavepoint); err != nil {
		// coverage:ignore reason: savepoint failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	refused, err := void(r.Context(), c, contractID, ids)
	if err == nil && refused == nil {
		return true
	}
	if err == nil {
		_, err = c.Tx.ExecContext(r.Context(), invoicesSavepointBack)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	if len(refused.Changed) == 0 {
		apierr.WriteError(w, refused.Message, refused.Status)
		return false
	}
	writeInvoicesChanged(w, r, c, contractID, refused.Changed)
	return false
}

func writeInvoicesChanged(w http.ResponseWriter, r *http.Request, c staffauth.Call, contractID string, changedIDs []string) {
	invoices, err := contractInvoices(r.Context(), c.Tx, c.PracticeID, contractID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	changed := []ContractInvoice{}
	for i, inv := range invoices {
		if !slices.Contains(changedIDs, inv.ID) {
			continue
		}
		// Stripe can say a payment is on its way before its webhook has.
		if inv.Status == invoicestatus.Open {
			invoices[i].PaymentProcessing = true
		}
		changed = append(changed, invoices[i])
	}
	apierr.WriteJSON(w, http.StatusConflict, InvoicesChangedResponse{
		Code: apierr.CodeInvoicesChanged, Message: msgInvoicesChanged,
		Conflict: InvoicesChangedConflict{Changed: changed, OpenInvoices: openInvoices(invoices)},
	})
}

const contractInvoicesQuery = `SELECT i.id, i.reference, i.status, i.amount_cents, i.due_at, ` + invoicestatus.PaymentOnItsWayExpr + `
	FROM invoices i WHERE i.contract_id = $1 ORDER BY i.due_at, i.reference, i.id`

// contractInvoices reads every Invoice raised on contractID, the soonest due
// first.
func contractInvoices(ctx context.Context, tx *sql.Tx, practiceID, contractID string) ([]ContractInvoice, error) {
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("contracts: load zone for invoices: %w", err)
	}
	rows, err := tx.QueryContext(ctx, contractInvoicesQuery, contractID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("contracts: list invoices: %w", err)
	}
	defer func() { _ = rows.Close() }()
	list := []ContractInvoice{}
	for rows.Next() {
		var inv ContractInvoice
		var dueAt time.Time
		if err := rows.Scan(&inv.ID, &inv.Reference, &inv.Status, &inv.AmountCents, &dueAt, &inv.PaymentProcessing); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("contracts: scan invoice: %w", err)
		}
		inv.DueOn = string(practicetimezone.DayOf(dueAt, zone))
		list = append(list, inv)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("contracts: iterate invoices: %w", err)
	}
	return list, nil
}

func openInvoices(invoices []ContractInvoice) []ContractInvoice {
	open := []ContractInvoice{}
	for _, inv := range invoices {
		if inv.Status == invoicestatus.Open {
			open = append(open, inv)
		}
	}
	return open
}
