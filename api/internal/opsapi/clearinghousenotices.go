package opsapi

import "time"

type ConsentChange string

const (
	ConsentWithdrawn  ConsentChange = "withdrawn"
	ConsentGivenAgain ConsentChange = "given_again"
)

type ClearinghouseNotice struct {
	ID           string        `json:"id"`
	PracticeName string        `json:"practiceName"`
	ForTesting   bool          `json:"forTesting"`
	Change       ConsentChange `json:"change"`
	ChangedAt    time.Time     `json:"changedAt"`
	To           string        `json:"to"`
	CopyTo       string        `json:"copyTo"`
	Subject      string        `json:"subject"`
	Body         string        `json:"body"`
}

type ClearinghouseNotices struct {
	Total int                   `json:"total"`
	Items []ClearinghouseNotice `json:"items"`
}

type ClearinghouseNoticeSent struct {
	Change ConsentChange `json:"change"`
	SentAt time.Time     `json:"sentAt"`
}
