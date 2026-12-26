package payments

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/money"
	"doula-cloud/api/internal/moneydoc"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

// invoiceStandings is what an Invoice's PDF says of where it stands. A paid
// one says so with its Payment instead.
var invoiceStandings = map[invoicestatus.Status]string{
	invoicestatus.Open:          "Not yet paid",
	invoicestatus.Void:          "Void. Nothing is owed on this invoice.",
	invoicestatus.Uncollectible: "Closed. Nothing more is owed on this invoice.",
}

const invoicePaymentOnItsWay = "A payment is on its way"

// invoicePDF is one Invoice as it stands when it is downloaded: it is drawn
// each time and never stored, so a paid Invoice reads as paid.
type invoicePDF struct {
	invoiceDocument
	paidWith
	amountCents    int64
	sentOn, dueOn  string
	isPaymentOnWay bool
}

const invoicePDFQuery = `SELECT i.amount_cents, i.created_at, i.due_at, ` + invoicestatus.PaymentOnItsWayExpr + `
	  FROM invoices i WHERE i.id = $1`

func readInvoicePDF(ctx context.Context, tx *sql.Tx, engagementID, invoiceID string) (invoicePDF, error) {
	var inv invoicePDF
	var err error
	if inv.invoiceDocument, err = readInvoiceDocument(ctx, tx, engagementID, invoiceID); err != nil {
		return inv, err
	}
	var sentAt, dueAt time.Time
	err = tx.QueryRowContext(ctx, invoicePDFQuery, invoiceID).Scan(&inv.amountCents, &sentAt, &dueAt, &inv.isPaymentOnWay)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return inv, fmt.Errorf("payments: read invoice pdf: %w", err)
	}
	zone, err := practicetimezone.Load(ctx, tx, inv.practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return inv, fmt.Errorf("payments: load invoice pdf zone: %w", err)
	}
	inv.sentOn, inv.dueOn = practiceDay(sentAt, zone), practiceDay(dueAt, zone)
	inv.paidWith, err = readPaidWith(ctx, tx, invoiceID, zone)
	return inv, err
}

func (inv invoicePDF) filename() string { return "invoice-" + inv.reference + ".pdf" }

func (inv invoicePDF) lines() []moneydoc.Line {
	lines := append(inv.opening("Invoice"),
		moneydoc.Line{Text: "Amount", Style: moneydoc.Heading},
		inv.forLine(),
		moneydoc.Line{Text: "Sent: " + moneydoc.Day(inv.sentOn)},
		moneydoc.Line{Text: "Payment due: " + moneydoc.Day(inv.dueOn)},
		moneydoc.Line{Text: "Amount: " + money.Dollars(inv.amountCents)},
		moneydoc.Line{Style: moneydoc.Gap},
	)
	if inv.status == invoicestatus.Paid && inv.payment.Method != nil {
		return append(lines, inv.paidWith.lines()...)
	}
	standing := invoiceStandings[inv.status]
	if inv.isPaymentOnWay {
		standing = invoicePaymentOnItsWay
	}
	return append(lines, moneydoc.Line{Text: standing})
}

// GetInvoicePDFHandler serves one of an Engagement's Invoices as a PDF
// (#3299), in any status, to whoever reads Invoice money (ADR-0008), and
// records who downloaded it. Must be mounted behind staffauth.Middleware.
func GetInvoicePDFHandler() apierr.Endpoint[apierr.Blob] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.Blob], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		invoiceID := c.ID("invoiceId")
		inv, err := readInvoicePDF(ctx, c.Tx, c.EngagementID, invoiceID)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, msgInvoiceNotFound, http.StatusNotFound)
			return
		}
		var body []byte
		if err == nil {
			body, err = moneydoc.Render(inv.lines())
		}
		if err == nil {
			err = recordInvoicePDFDownload(ctx, c, inv, invoiceID)
		}
		if err != nil {
			// coverage:ignore reason: an internal fpdf encoding error or a DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		moneydoc.Serve(w, inv.filename(), body)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.NotAmbientContractor(), staffauth.PathID("Invoice", "invoiceId"))
}

func recordInvoicePDFDownload(ctx context.Context, c staffauth.Call, inv invoicePDF, invoiceID string) error {
	diff, err := json.Marshal(map[string]string{"reference": inv.reference})
	if err != nil {
		// coverage:ignore reason: marshaling a map of strings cannot fail
		return fmt.Errorf("payments: marshal invoice pdf download: %w", err)
	}
	if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID),
		activity.ActionInvoicePDFDownloaded, diff, activity.About(activity.DiffKeyInvoiceID, invoiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: record invoice pdf download: %w", err)
	}
	return nil
}
