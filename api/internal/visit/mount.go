package visit

import (
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// Mount registers the Visit list and its writes. None of the writes
// declares a role of its own beyond attaching=true: reaching the
// Engagement is AttachingWrite's CanAccessEngagement check, and who a
// Visit may be assigned to is decided per act inside the handler (#268,
// see assignee in roles.go) rather than per endpoint. Each carries
// attaching=true: staffauth.AttachingWrite is ADR-0008's write-side seam,
// attaching the acting Doula to the Engagement once the write succeeds.
// CreateHandler was newly wrapped Replayable in the 2026 idempotency-stance
// review -- an unconditional INSERT with a fresh id and no uniqueness
// guard, so a double-click logged a Visit twice. ScheduleHandler (#250)
// and NotesHandler (#251) join ReassignHandler as Exempt for the same
// reason: each is a plain "set this field to the given value" UPDATE, so
// re-sending an identical body is already a no-op.
//
// NotesHandler and ScheduleHandler both edit a field on a Visit that
// already exists, and neither asserts a role: the only gate on either is
// AttachingWrite's own CanAccessEngagement check, the same one ADR-0008's
// read table already applies. See notes.go's own doc comment for the
// argument, and schedule.go's for why #268 brought Schedule in line with
// it -- gating a reschedule on the Doula role refused the Admin whose job
// scheduling is.
//
// CreateHandler's own Replayable classification re-checked for #250's
// scheduledAt field and again for #268's staffId: idempotency.Wrap keys
// purely on the Idempotency-Key header plus practiceID/staffID
// (idempotency.go's lookup/save), and replays whatever status/body the
// first call produced without ever re-reading the second call's body.
// Adding a field to CreateRequest changes nothing that decision depends
// on -- and because the stored body is replayed verbatim, a retry of a
// create that named a colleague answers with that same colleague rather
// than re-deciding who the Visit is for.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, enq tasknudge.Enqueuer) {
	// The Practice-wide schedule (#263): every scheduled Visit at the
	// Practice in one read, soonest first, rather than one Engagement page
	// per Client. AnyStaff, not OwnerAndAdmin -- unlike the money and
	// Contract roll-ups, ADR-0008's read table does have a row for this
	// noun, and the handler applies its contractor half itself as a row
	// filter rather than as a refusal. See PracticeScheduleHandler's own
	// doc comment.
	g.Get("/api/practices/{practiceId}/visits", staffauth.AnyStaff, PracticeScheduleHandler())
	// #2870, #1829: the schedule read with its narrowing, cursor and search
	// in a body, the only way to search it -- the GET refuses ?q and
	// ?search, since a search can be a Client's name. A read, so nothing to
	// replay.
	ir.ExemptGated("POST /api/practices/{practiceId}/visits/list",
		"a read sent as a POST so a Client's name stays out of the URL (#1829): it writes nothing, so a repeat has nothing to replay",
		false, staffauth.AnyStaff, ScheduleListHandler())
	// Every Visit waiting for a new Doula, dated or not (#2874). OwnerAndAdmin:
	// reassigning is theirs, and a Doula has no use for what others left.
	g.Get("/api/practices/{practiceId}/visits/waiting", staffauth.OwnerAndAdmin, WaitingVisitsHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/visits/waiting/list",
		"a read sent as a POST so the Client's name in its cursor stays out of the URL (#4011): it writes nothing, so a repeat has nothing to replay",
		false, staffauth.OwnerAndAdmin, WaitingVisitsListHandler())
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/visits", staffauth.AnyStaff, ListHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/engagements/{engagementId}/visits/list",
		"a read sent as a POST so the day of the Visit in its cursor stays out of the URL (#4011): it writes nothing, so a repeat has nothing to replay",
		false, staffauth.AnyStaff, PageHandler())
	// Who may be named on a Visit at this Engagement (#911). OwnerAndAdmin,
	// not AnyStaff: it answers a roster question, and naming a colleague is
	// scheduling, which ADR-0006 and ADR-0008 put with the Owner and the
	// Admin. A sibling of /visits rather than a child of it -- it is about
	// the Engagement, not about any one Visit, and both pickers on the page
	// (create and reassign) read the one list.
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/visit-assignees",
		staffauth.OwnerAndAdmin, AssigneesHandler())
	ir.Replayable("POST /api/practices/{practiceId}/engagements/{engagementId}/visits", true, CreateHandler(enq))
	ir.Replayable("POST /api/practices/{practiceId}/engagements/{engagementId}/visits/batch", true, CreateBatchHandler(enq))
	ir.Exempt("PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}",
		"plain UPDATE staff_id = $1 WHERE id = $2; sets the assignment to the given value, so re-sending the same body is a no-op",
		true, ReassignHandler(enq))
	ir.Exempt("PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/schedule",
		"UPDATE scheduled_at, scheduled_end_at WHERE id = $3, which sets the plan to the given values (or clears it), so re-sending the same body is a no-op; the automatic intake -> active move it can also make (#895) is itself conditional on the Engagement still being at intake, so the second send writes nothing there either",
		true, ScheduleHandler())
	ir.Exempt("PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/notes",
		"plain UPDATE notes = $1 WHERE id = $2; sets the notes to the given value (or clears them to empty), so re-sending the same body is a no-op",
		true, NotesHandler())
	ir.Exempt("PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/timing",
		"UPDATE started_at, duration_minutes to the values the body names (a field left out keeps its value), and a write that changes nothing records nothing, so re-sending the same body is a no-op",
		true, TimingHandler())
	ir.Exempt("PUT /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/type",
		"UPDATE recorded_type to the value the body names, and a write that changes nothing records nothing, so re-sending the same body is a no-op",
		true, SetTypeHandler())
	ir.Exempt("PUT /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/hours-kind",
		"UPDATE recorded_overnight to the value the body names, and a write that changes nothing records nothing, so re-sending the same body is a no-op",
		true, SetHoursKindHandler())
	ir.Exempt("PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/place",
		"UPDATE place to the value the body names (or clears it), and a write that changes nothing records nothing, so re-sending the same body is a no-op",
		true, PlaceHandler())
}
