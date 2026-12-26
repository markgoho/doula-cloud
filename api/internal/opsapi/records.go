package opsapi

import (
	"time"

	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/feedback"
	"doula-cloud/api/internal/legal"
)

type FeedbackSummary struct {
	ID      string               `json:"id"`
	Kind    feedback.Kind        `json:"kind"`
	RouteID string               `json:"routeId"`
	SentAt  time.Time            `json:"sentAt"`
	Issue   feedback.IssueStatus `json:"issue"`
}

type FeedbackPage struct {
	Items      []FeedbackSummary `json:"items"`
	NextCursor *string           `json:"nextCursor,omitempty"`
	HasMore    bool              `json:"hasMore"`
}

// SenderKind is whether a Feedback piece came from a Staff member or a Client.
type SenderKind string

const (
	SenderStaff  SenderKind = "staff"
	SenderClient SenderKind = "client"
)

type FeedbackSender struct {
	Kind  SenderKind `json:"kind"`
	Name  string     `json:"name"`
	Email string     `json:"email"`
}

type FeedbackPiece struct {
	ID           string               `json:"id"`
	Kind         feedback.Kind        `json:"kind"`
	Text         string               `json:"text"`
	PageURL      string               `json:"pageUrl"`
	RouteID      string               `json:"routeId"`
	AppBuild     string               `json:"appBuild"`
	ScreenWidth  int                  `json:"screenWidth"`
	Browser      string               `json:"browser"`
	SentAt       time.Time            `json:"sentAt"`
	Role         string               `json:"role"`
	PracticeID   string               `json:"practiceId,omitempty"`
	PracticeName string               `json:"practiceName,omitempty"`
	Sender       FeedbackSender       `json:"sender"`
	Issue        feedback.IssueStatus `json:"issue"`
}

// Name is null for a Feedback piece, and for a Staff member no longer on file.
type LogSubject struct {
	Kind    SubjectKind `json:"kind"`
	ID      string      `json:"id"`
	Name    *string     `json:"name,omitzero"`
	Deleted bool        `json:"deleted"`
}

type LogOwner struct {
	ID   string  `json:"id"`
	Name *string `json:"name,omitzero"`
}

type LogRow struct {
	ID       string    `json:"id"`
	At       time.Time `json:"at"`
	Operator string    `json:"operator"`
	// ThroughConnector is true for an act Claude made with the operator's key.
	ThroughConnector bool        `json:"throughConnector"`
	Action           LogAction   `json:"action"`
	Subject          *LogSubject `json:"subject,omitzero"`
	Details          ActDetails  `json:"details"`
}

type LogPage struct {
	Items      []LogRow `json:"items"`
	NextCursor *string  `json:"nextCursor,omitempty"`
	HasMore    bool     `json:"hasMore"`
}

type RefundOwner struct {
	StaffID string `json:"staffId"`
	Name    string `json:"name"`
}

type RefundCheck struct {
	PracticeName string               `json:"practiceName"`
	Owners       []RefundOwner        `json:"owners"`
	Quote        *billing.RefundQuote `json:"quote,omitzero"`
}

type RefundResult struct {
	PracticeName    string `json:"practiceName"`
	Credits         int    `json:"credits"`
	AmountCents     int64  `json:"amountCents"`
	TaxCents        int64  `json:"taxCents"`
	RequestedByName string `json:"requestedByName"`
	RequestedOn     string `json:"requestedOn"`
}

type FoundStaff struct {
	StaffID       string   `json:"staffId"`
	Name          string   `json:"name"`
	Email         string   `json:"email"`
	PracticeNames []string `json:"practiceNames"`
}

type StaffLookupResult struct {
	Staff []FoundStaff `json:"staff"`
}

type SecondFactorStaff struct {
	StaffName     string   `json:"staffName"`
	PracticeNames []string `json:"practiceNames"`
}

type LegalVersion struct {
	Document     legal.DocumentKey `json:"document"`
	DocumentName string            `json:"documentName"`
	Version      string            `json:"version"`
	Change       string            `json:"change"`
	Material     bool              `json:"material"`
	PublishedAt  *time.Time        `json:"publishedAt,omitzero"`
}

type LegalVersionList struct {
	Items []LegalVersion `json:"items"`
}

type LegalVersionCheck struct {
	Document     legal.DocumentKey `json:"document"`
	DocumentName string            `json:"documentName"`
	Version      string            `json:"version"`
	Change       string            `json:"change"`
	Material     bool              `json:"material"`
	Owners       int               `json:"owners"`
	PublishedAt  *time.Time        `json:"publishedAt,omitzero"`
}

type LegalPublication struct {
	Document     legal.DocumentKey `json:"document"`
	DocumentName string            `json:"documentName"`
	Version      string            `json:"version"`
	Material     bool              `json:"material"`
	PublishedAt  time.Time         `json:"publishedAt"`
	Queued       int               `json:"queued"`
}
