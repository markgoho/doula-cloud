package opsapi

import (
	"time"

	"doula-cloud/api/internal/stripemode"
)

type UndeliveredEvents struct {
	Count   int  `json:"count"`
	AtLeast bool `json:"atLeast"`
}

// PlatformAccountID and Undelivered are null when Stripe could not be read.
type StripeView struct {
	Mode              stripemode.Mode    `json:"mode"`
	PlatformAccountID *string            `json:"platformAccountId,omitzero"`
	Undelivered       *UndeliveredEvents `json:"undelivered,omitzero"`
}

type WebhookRefusals struct {
	Signature int `json:"signature"`
	Livemode  int `json:"livemode"`
	Body      int `json:"body"`
	Payload   int `json:"payload"`
	Other     int `json:"other"`
	Failed    int `json:"failed"`
}

// LastArrivalAt is the last verified request; a refused one never moves it.
type WebhookRoute struct {
	Route         string          `json:"route"`
	LastArrivalAt *time.Time      `json:"lastArrivalAt,omitzero"`
	Refusals      WebhookRefusals `json:"refusals"`
}

// LastArrivalAt is null for a handled type not seen in the 90 days the arrivals are kept.
type EventTypeView struct {
	Route         string     `json:"route"`
	Type          string     `json:"type"`
	LastArrivalAt *time.Time `json:"lastArrivalAt,omitzero"`
}

// One count per state of outbox.Status, so a send and a skip read apart; Bounced and Complained are only ever nonzero for portal_invite_outbox.
// OldestDueAt is when the oldest pending row that is due now came due, null when none is.
type OutboxView struct {
	Name         string     `json:"name"`
	Pending      int        `json:"pending"`
	Sent         int        `json:"sent"`
	Skipped      int        `json:"skipped"`
	DeadLettered int        `json:"deadLettered"`
	Bounced      int        `json:"bounced"`
	Complained   int        `json:"complained"`
	OldestDueAt  *time.Time `json:"oldestDueAt,omitzero"`
}

// Both are null while the gate is closed; OpenedBy is also null for a gate opened before openings named an operator.
type GateView struct {
	OpenedAt *time.Time `json:"openedAt,omitzero"`
	OpenedBy *string    `json:"openedBy,omitzero"`
}

type AllowlistEntry struct {
	Address    string    `json:"address"`
	ForTesting bool      `json:"forTesting"`
	AddedAt    time.Time `json:"addedAt"`
	AddedBy    *string   `json:"addedBy,omitzero"`
}

type AllowlistView struct {
	Total int              `json:"total"`
	Items []AllowlistEntry `json:"items"`
}

type SignupView struct {
	Gate      GateView      `json:"gate"`
	Allowlist AllowlistView `json:"allowlist"`
}

type SystemView struct {
	Stripe     StripeView      `json:"stripe"`
	Webhooks   []WebhookRoute  `json:"webhooks"`
	EventTypes []EventTypeView `json:"eventTypes"`
	Outboxes   []OutboxView    `json:"outboxes"`
	Signup     SignupView      `json:"signup"`
}

// CheckResult is how many outboxes the Scheduler's check found failing.
type CheckResult struct {
	Failing int `json:"failing"`
}

type SignupGateState struct {
	OpenedAt *time.Time `json:"openedAt,omitzero"`
}

type SignupAddressResult struct {
	Address    string    `json:"address"`
	ForTesting bool      `json:"forTesting"`
	AddedAt    time.Time `json:"addedAt"`
}
