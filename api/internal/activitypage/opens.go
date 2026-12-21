package activitypage

import "doula-cloud/api/internal/activity"

// Opens is the thing a Staff reader's entry opens (#3623): its kind and the
// ids the app builds its address from. The app owns the address.
// activityopen decides it.
type Opens struct {
	Kind         activity.Target `json:"kind"`
	EngagementID string          `json:"engagementId,omitempty"`
	ClientID     string          `json:"clientId,omitempty"`
	ContractID   string          `json:"contractId,omitempty"`
	InvoiceID    string          `json:"invoiceId,omitempty"`
	VisitID      string          `json:"visitId,omitempty"`
	OfferID      string          `json:"offerId,omitempty"`
	SuperbillID  string          `json:"superbillId,omitempty"`
	ClaimID      string          `json:"claimId,omitempty"`
	RequestID    string          `json:"requestId,omitempty"`
	StaffID      string          `json:"staffId,omitempty"`
	Section      string          `json:"section,omitempty"`
}

// Value is one value of a Detail: whatever the diff held under its key, which
// is the Practice's own to shape, so the set is open.
type Value any

// Detail is a Staff reader's entry's structured detail: its kind and its
// values, by the diff's own keys. A Doula's id key is joined by her name
// under the same key with Id turned to Name.
type Detail struct {
	Kind   activity.DetailKind `json:"kind"`
	Values map[string]Value    `json:"values"`
}

// OpenEntry is one row a reader is already allowed to see: activitygate
// has passed it, so the reader reaches its subject.
type OpenEntry struct {
	SubjectKind string
	SubjectID   string
	Action      string
	Diff        []byte
}

// Said is what activityopen decides for one OpenEntry. Either may be nil.
type Said struct {
	Opens  *Opens
	Detail *Detail
}
