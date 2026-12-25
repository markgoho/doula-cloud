package opsapi

import "time"

// OutboxBlock is why a failed outbox row cannot be sent again.
type OutboxBlock string

const (
	OutboxBlockTokenCleared OutboxBlock = "token_cleared"
	OutboxBlockClaim        OutboxBlock = "claim"
)

// OutboxFailure is one row that failed after its retries. It names no
// Practice and no recipient, and leaves out the row's error, whose words can
// hold either. FailedAt is null for a row that failed before the time was
// recorded.
type OutboxFailure struct {
	Outbox    string       `json:"outbox"`
	ID        string       `json:"id"`
	Attempts  int          `json:"attempts"`
	FailedAt  *time.Time   `json:"failedAt,omitzero"`
	BlockedBy *OutboxBlock `json:"blockedBy,omitzero"`
}

// OutboxFailures holds the rows that can be sent again first.
type OutboxFailures struct {
	Total int             `json:"total"`
	Items []OutboxFailure `json:"items"`
}

type OutboxRowRequeued struct {
	Outbox   string    `json:"outbox"`
	QueuedAt time.Time `json:"queuedAt"`
}

// OutboxRowRequeuedDetails keeps when the row failed and after how many
// attempts, which the row itself forgets once it is queued again.
type OutboxRowRequeuedDetails struct {
	RequestKey string     `json:"requestKey"`
	Outbox     string     `json:"outbox"`
	RowID      string     `json:"rowId"`
	Attempts   int        `json:"attempts"`
	FailedAt   *time.Time `json:"failedAt,omitzero"`
}

func (OutboxRowRequeuedDetails) Action() LogAction { return ActOutboxRowRequeued }
