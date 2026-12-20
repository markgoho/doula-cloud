// Package billingmode names a Practice's choice of billing rail, the
// billing_mode column of practices. It imports nothing of this repo's own,
// so staffauth, which payments imports and so cannot import back, can type
// the Practice session's field with it and the generated TypeScript gets the
// union.
package billingmode

// BillingMode is a Practice's choice of billing rail (#271): Stripe-hosted
// Invoicing, or an Invoice the Practice raises and collects by hand.
// Never inferred from an absent Stripe Connect account -- a Practice that
// has never connected Stripe and a Practice that has deliberately chosen
// to bill by hand are different facts, and the grilling session that
// scoped this ticket rejected assuming one from the other.
type BillingMode string

// The two values BillingMode takes.
const (
	Stripe BillingMode = "stripe"
	ByHand BillingMode = "by_hand"
)
