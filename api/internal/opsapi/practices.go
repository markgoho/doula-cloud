package opsapi

import "time"

type PracticeOwner struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

type PracticeConnect struct {
	Connected       bool       `json:"connected"`
	CardPayments    string     `json:"cardPayments"`
	Payouts         string     `json:"payouts"`
	RequirementsDue []string   `json:"requirementsDue"`
	UpdatedAt       *time.Time `json:"updatedAt,omitzero"`
}

// A grant given before ops has no giver: the column that named one is gone.
type PracticeGrant struct {
	Credits int       `json:"credits"`
	GivenBy *string   `json:"givenBy,omitzero"`
	GivenAt time.Time `json:"givenAt"`
}

type DeletionStanding string

const (
	StandingPendingDeletion DeletionStanding = "pending_deletion"
	StandingFinalizeOverdue DeletionStanding = "finalize_overdue"
	StandingDeleted         DeletionStanding = "deleted"
)

// Standing is the Practice's deletion standing as ops_practice_list reads
// it at the request's instant (00172's practice_standing_at): pending_deletion,
// finalize_overdue or deleted. An active Practice has no deletion at all.
type PracticeDeletion struct {
	Standing    DeletionStanding `json:"standing"`
	RequestedAt time.Time        `json:"requestedAt"`
	FinalizesAt time.Time        `json:"finalizesAt"`
	DeletedAt   *time.Time       `json:"deletedAt,omitzero"`
}

// Source is always null until #1393 records one.
type PracticeRow struct {
	ID                 string            `json:"id"`
	Name               string            `json:"name"`
	SignedUpAt         time.Time         `json:"signedUpAt"`
	Owners             []PracticeOwner   `json:"owners"`
	StaffCount         int               `json:"staffCount"`
	StripeConnect      PracticeConnect   `json:"stripeConnect"`
	CreditsHeld        int               `json:"creditsHeld"`
	EngagementsStarted int               `json:"engagementsStarted"`
	FoundingGrant      *PracticeGrant    `json:"foundingGrant,omitzero"`
	Deletion           *PracticeDeletion `json:"deletion,omitzero"`
	Source             *string           `json:"source,omitzero"`
	OpenFeedback       int               `json:"openFeedback"`
	ForTesting         bool              `json:"forTesting"`
}

type PracticePage struct {
	Items      []PracticeRow `json:"items"`
	NextCursor *string       `json:"nextCursor,omitempty"`
	HasMore    bool          `json:"hasMore"`
}

type DormantPractice struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	SignedUpAt    time.Time  `json:"signedUpAt"`
	Balance       int        `json:"balance"`
	LastContactAt *time.Time `json:"lastContactAt,omitzero"`
	ForTesting    bool       `json:"forTesting"`
}

type DormantPage struct {
	Items      []DormantPractice `json:"items"`
	NextCursor *string           `json:"nextCursor,omitempty"`
	HasMore    bool              `json:"hasMore"`
}

type ForTestingView struct {
	PracticeName string `json:"practiceName"`
	ForTesting   bool   `json:"forTesting"`
}

type DeletionView struct {
	PracticeName         string     `json:"practiceName"`
	ForTesting           bool       `json:"forTesting"`
	Pending              bool       `json:"pending"`
	FinalizeAt           *time.Time `json:"finalizeAt,omitempty"`
	HasUnsettledInvoices bool       `json:"hasUnsettledInvoices"`
}

type DeletionResult struct {
	PracticeName string    `json:"practiceName"`
	FinalizeAt   time.Time `json:"finalizeAt"`
}

type FoundingGrantCheck struct {
	PracticeName   string `json:"practiceName"`
	StaffCount     int    `json:"staffCount"`
	Credits        int    `json:"credits"`
	GrantedCredits *int   `json:"grantedCredits,omitzero"`
}

type FoundingGrantResult struct {
	PracticeName string `json:"practiceName"`
	StaffCount   int    `json:"staffCount"`
	Credits      int    `json:"credits"`
}
