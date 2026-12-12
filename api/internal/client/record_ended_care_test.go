package client_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/testdb"
)

const endedWithCompletion = "engagement_completed"

type castReader struct{ Name, UID string }

func (c *cast) moneyReaders() []castReader {
	return []castReader{{ownerRole, c.OwnerUID}, {adminRole, c.AdminUID}, {castEmployee, c.EmployeeUID}}
}

func (c *cast) endAttachment(t *testing.T, engagementID, staffID, reason, endedAt string) {
	t.Helper()
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, attached_at, ended_at, ended_by, ended_reason)
		 VALUES ($1, $2, 'granted', $2, $4::timestamptz - interval '60 days', $4::timestamptz, $2, $3::attachment_ending)`,
		engagementID, staffID, reason, endedAt,
	); err != nil {
		t.Fatalf("seed ended attachment: %v", err)
	}
}

func TestDetailHandler_NamesTheDoulasWhoHeldFinishedCareWhenItEnded(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	c.endAttachment(t, f.Finished, c.EmployeeID, endedWithCompletion, "2026-03-01T15:00:00Z")
	c.endAttachment(t, f.Finished, c.OwnerID, "taken_off", "2026-01-10T15:00:00Z")

	for _, reader := range c.moneyReaders() {
		t.Run(reader.Name, func(t *testing.T) {
			out := c.detailOf(t, reader.UID, f.ClientID)

			finished := out.Engagements[1]
			if finished.EngagementID != f.Finished || len(finished.Doulas) != 1 || finished.Doulas[0].Name != "Test Staff "+c.EmployeeUID {
				t.Fatalf("finished doulas = %+v, want only the Doula who held it when it ended", finished.Doulas)
			}
			open := out.Engagements[0]
			if len(open.Doulas) != 2 {
				t.Fatalf("open doulas = %+v, want the two attached now", open.Doulas)
			}
		})
	}
}

func TestDetailHandler_ContractorIsStillServedOnlyCareSheIsAttachedTo(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	c.endAttachment(t, f.Finished, c.AttachedID, endedWithCompletion, "2026-03-01T15:00:00Z")

	raw := c.rawDetail(t, c.AttachedUID, f.ClientID)

	engagements, _ := raw["engagements"].([]any)
	if len(engagements) != 1 {
		t.Fatalf("engagements = %v, want only the one she is attached to now", engagements)
	}
	line, _ := engagements[0].(map[string]any)
	if line["engagementId"] != f.Open {
		t.Fatalf("engagement = %v, want %s", line["engagementId"], f.Open)
	}
}

func TestDetailHandler_ServesWhenFinishedCareEndedFromTheDayItsLastDoulaLeft(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	c.endAttachment(t, f.Finished, c.EmployeeID, endedWithCompletion, "2026-03-01T15:00:00Z")

	finished := c.detailOf(t, c.OwnerUID, f.ClientID).Engagements[1]

	want := time.Date(2026, 3, 1, 15, 0, 0, 0, time.UTC)
	if finished.EndedAt == nil || !finished.EndedAt.Equal(want) {
		t.Fatalf("endedAt = %v, want %v", finished.EndedAt, want)
	}
}

func TestDetailHandler_PrefersTheLedgersCompletionOverTheDayADoulaLeft(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	c.endAttachment(t, f.Finished, c.EmployeeID, endedWithCompletion, "2026-03-01T15:00:00Z")
	testdb.SeedActivity(t, c.DB, c.PracticeID, activity.SubjectEngagement, f.Finished, string(activity.ActionEngagementCompleted), activity.StaffActor(c.OwnerID))

	finished := c.detailOf(t, c.OwnerUID, f.ClientID).Engagements[1]

	if finished.EndedAt == nil || finished.EndedAt.Year() == 2026 && finished.EndedAt.Month() == time.March {
		t.Fatalf("endedAt = %v, want the completion's own instant, not the Doula's", finished.EndedAt)
	}
}

func TestDetailHandler_ServesTheDueDayOfWhatIsNotYetDueToWhoMayReadMoney(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)

	for _, reader := range c.moneyReaders() {
		t.Run(reader.Name, func(t *testing.T) {
			out := c.detailOf(t, reader.UID, f.ClientID)

			open, finished := out.Engagements[0], out.Engagements[1]
			soon := time.Now().Add(30 * 24 * time.Hour)
			if open.OwedDueAt == nil || open.OwedDueAt.Sub(soon).Abs() > time.Hour {
				t.Fatalf("open owedDueAt = %v, want about 30 days out", open.OwedDueAt)
			}
			if finished.OwedDueAt != nil {
				t.Fatalf("finished owedDueAt = %v, want none: what it owes is already late", finished.OwedDueAt)
			}
		})
	}
}

func TestDetailHandler_ServesTheEarliestDueDayAmongSeveralNotYetDue(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	var contractID string
	if err := c.DB.Admin.QueryRowContext(t.Context(), `SELECT id FROM contracts WHERE engagement_id = $1`, f.Open).Scan(&contractID); err != nil {
		t.Fatalf("read contract: %v", err)
	}
	seedInvoiceDue(t, c.DB, c.PracticeID, contractID, openInvoiceStatus, 1000, "10 days")

	open := c.detailOf(t, c.OwnerUID, f.ClientID).Engagements[0]

	soon := time.Now().Add(10 * 24 * time.Hour)
	if open.OwedDueAt == nil || open.OwedDueAt.Sub(soon).Abs() > time.Hour {
		t.Fatalf("open owedDueAt = %v, want the nearest, about 10 days out", open.OwedDueAt)
	}
}

func TestDetailHandler_ContractorIsServedNoDueDay(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)

	raw := c.rawDetail(t, c.AttachedUID, f.ClientID)

	engagements, _ := raw["engagements"].([]any)
	line, _ := engagements[0].(map[string]any)
	if _, ok := line["owedDueAt"]; ok {
		t.Fatal("owedDueAt is present for a contractor Doula; ADR-0008 refuses her money")
	}
}

func TestDetailHandler_ServesTheDatesOfThePortalInvite(t *testing.T) {
	c := newCast(t)
	invited := c.seedPerson(t, person{Given: "Ruthanne", Email: "ruthanne@example.com"})
	outbox := seedPendingOutboxRow(t, c.DB, invited)
	if _, err := c.DB.Admin.ExecContext(t.Context(), `UPDATE portal_invite_outbox SET status = 'sent', sent_at = '2026-11-30T15:00:00Z' WHERE id = $1`, outbox); err != nil {
		t.Fatalf("mark sent: %v", err)
	}

	for _, reader := range c.moneyReaders() {
		t.Run(reader.Name, func(t *testing.T) {
			out := c.detailOf(t, reader.UID, invited)

			dates := out.PortalInvite
			if dates == nil || dates.SentAt == nil || dates.SentAt.Format(time.RFC3339) != "2026-11-30T15:00:00Z" {
				t.Fatalf("portalInvite = %+v, want sent Nov 30", dates)
			}
			if dates.ExpiresAt == nil || dates.AcceptedAt != nil {
				t.Fatalf("portalInvite = %+v, want an expiry and no acceptance", dates)
			}
		})
	}
}

func TestDetailHandler_ServesWhenThePortalInviteWasAccepted(t *testing.T) {
	c := newCast(t)
	clientID, engagementID := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, givenCamille, "camille@example.com", stateActive)
	seedAcceptedPortalUser(t, c.DB, clientID)
	testdb.SeedActivity(t, c.DB, c.PracticeID, activity.SubjectEngagement, engagementID, string(activity.ActionPortalAccountProvisioned), activity.ClientActor(clientID))

	dates := c.detailOf(t, c.OwnerUID, clientID).PortalInvite

	if dates == nil || dates.AcceptedAt == nil || dates.ExpiresAt != nil {
		t.Fatalf("portalInvite = %+v, want an acceptance and no expiry", dates)
	}
}

func TestDetailHandler_ServesNoPortalDatesToAClientNeverInvited(t *testing.T) {
	c := newCast(t)
	id := c.seedPerson(t, person{Given: "Lucia", Email: "lucia@example.com"})

	if got := c.detailOf(t, c.OwnerUID, id).PortalInvite; got != nil {
		t.Fatalf("portalInvite = %+v, want none", got)
	}
}
