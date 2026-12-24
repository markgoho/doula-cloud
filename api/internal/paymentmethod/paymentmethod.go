// Package paymentmethod names the ways money recorded by hand was paid. It
// imports nothing, so the packages payments itself reads can name one too.
package paymentmethod

// PaymentMethod is the closed set of ways a manually recorded Payment
// (#271) can have arrived.
type PaymentMethod string

// The four values PaymentMethod takes.
const (
	Check        PaymentMethod = "check"
	BankTransfer PaymentMethod = "bank_transfer"
	Cash         PaymentMethod = "cash"
	Other        PaymentMethod = "other"
)
