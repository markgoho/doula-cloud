package claimcharge

import (
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// maxAmountCents is $99,999.99, which a line's 99 units keep inside the
// column that stores its charge.
const maxAmountCents = 9_999_999

// The refusals a write gives.
const (
	MsgAmount     = "Enter a charge from $0.01 to $99,999.99, or leave it empty"
	MsgNotOffered = "DoulaCloud does not bill this service on a Claim"
	MsgTwice      = "Enter one charge for each service"
	msgCheck      = "Check the claim charges and try again"
)

// Charges is the body PutHandler reads.
type Charges struct {
	Charges []Charge `json:"charges"`
}

// Answer is what both handlers answer: every service a Claim can bill, whether
// or not it has a charge, and the rules behind what a charge is.
type Answer struct {
	Charges []Charge               `json:"charges"`
	Rules   []payerrates.ShownRule `json:"rules"`
}

func answer(charges []Charge) Answer {
	return Answer{Charges: charges, Rules: payerrates.ChargeRules()}
}

// Mount registers a Practice's claim charges (#3705), Owner and Admin only.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get("/api/practices/{practiceId}/claim-charges", staffauth.OwnerAndAdmin, GetHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/claim-charges",
		"full replacement of the Practice's claim charges; re-sending the same body is a no-op that records nothing new",
		false, staffauth.OwnerAndAdmin, PutHandler())
}

func internalError(w http.ResponseWriter) {
	// coverage:ignore reason: only reached on a DB failure, not exercised by unit tests
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

// GetHandler reads the Practice's claim charges.
func GetHandler() apierr.Endpoint[Answer] {
	return staffauth.HandlerOf(func(w apierr.Reply[Answer], r *http.Request, c staffauth.Call) {
		card, err := Read(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		charges := Offered(payerrates.Must())
		for i := range charges {
			if cents, ok := card[charges[i].key()]; ok {
				charges[i].AmountCents = &cents
			}
		}
		w.JSON(http.StatusOK, answer(charges))
	})
}

// PutHandler replaces the Practice's claim charges. A service the body leaves
// out, or gives no amount, has no charge afterward.
func PutHandler() apierr.Endpoint[Answer] {
	return staffauth.HandlerOf(func(w apierr.Reply[Answer], r *http.Request, c staffauth.Call) {
		var req Charges
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		after, refusal := settled(req.Charges)
		if len(refusal) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgCheck, refusal)
			return
		}
		before, err := Read(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := replace(r.Context(), c.Tx, c.PracticeID, c.StaffID, before, after); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		w.JSON(http.StatusOK, answer(after))
	})
}

// settled is every offered service with the amount asked for it, or what is
// wrong with the request, by field.
func settled(asked []Charge) ([]Charge, map[string]string) {
	offered := Offered(payerrates.Must())
	at := map[key]int{}
	for i, charge := range offered {
		at[charge.key()] = i
	}
	refusal := map[string]string{}
	named := map[key]bool{}
	for i, charge := range asked {
		k := charge.key()
		index, ok := at[k]
		switch {
		case !ok:
			refusal[fmt.Sprintf("charges[%d].procedureCode", i)] = MsgNotOffered
			continue
		case named[k]:
			refusal[fmt.Sprintf("charges[%d].procedureCode", i)] = MsgTwice
			continue
		case charge.AmountCents != nil && (*charge.AmountCents <= 0 || *charge.AmountCents > maxAmountCents):
			refusal[fmt.Sprintf("charges[%d].amountCents", i)] = MsgAmount
		}
		named[k] = true
		offered[index].AmountCents = charge.AmountCents
	}
	return offered, refusal
}
