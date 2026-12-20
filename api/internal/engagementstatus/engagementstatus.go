// Package engagementstatus names an Engagement's stored lifecycle stage, the
// engagement_status enum of 00005_client_engagement.sql as 00057 left it. It
// imports nothing of this repo's own, so client, which engagement imports and
// so cannot import back, can type a response field with it and the generated
// TypeScript gets the union.
package engagementstatus

// Status is an Engagement's lifecycle stage.
type Status string

// The three values of engagement_status.
const (
	Intake    Status = "intake"
	Active    Status = "active"
	Completed Status = "completed"
)
