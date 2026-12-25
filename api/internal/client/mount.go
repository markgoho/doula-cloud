// Package client is the Staff-side BFF write surface for a Client record:
// search, lookup-before-insert create, edit (with the match-query block
// and the invite revoke), the detail read, and the Client-shaped list.
// ADR-0017 (docs/adr/0017-twelve-columns-a-practice-defined-layer-and-an-
// engagement-that-is-asked-for.md). Saving a Client here is free and
// starts nothing -- an Engagement comes only from an approved Engagement
// Request, built elsewhere.
package client

import (
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

// Mount registers the Client write surface (#397): search, lookup-before-insert
// create, the detail read, edit, merge and erasure. Saving or editing a
// Client is free and creates no Engagement -- that split off into a
// separate Engagement Request, built elsewhere. Role gating beyond "any
// Staff member" (the contractor create/search refusal, the attached-Clients
// narrowing on edit/detail) is enforced inside each handler via
// staffauth.Reader, the same pattern engagement.DetailHandler uses for
// CanAccessEngagement.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get("/api/practices/{practiceId}/clients", staffauth.AnyStaff, ListHandler())
	// #2095: the Overview's Clients card. AnyStaff like the list; the
	// contractor narrowing is inside, as the list's is. The literal
	// segment outranks {clientId} below in the mux's precedence.
	g.Get("/api/practices/{practiceId}/clients/count", staffauth.AnyStaff, CountHandler())
	// The Clients list's "Doula" filter and "Only my Clients" switch: how many
	// Clients each Doula holds, in one read. AnyStaff like the list; a
	// contractor is narrowed to her own count inside.
	g.Get("/api/practices/{practiceId}/clients/doula-counts", staffauth.AnyStaff, DoulaCountsHandler())
	// #1829: a read sent as a POST, so the four fields a Client is
	// searched on travel in the body and never in a request log's URL.
	// AnyStaff is the declaration the GET it replaced carried; the
	// contractor refusal stays inside the handler, as it is for the
	// create below.
	ir.ExemptGated("POST /api/practices/{practiceId}/clients/search",
		"a read sent as a POST so a Client's details stay out of the URL (#1829): it writes nothing, so a repeat has nothing to replay",
		false, staffauth.AnyStaff, SearchHandler())
	// #1829: the Clients list read with its filters in a body, the only way
	// to filter by name -- the GET refuses ?q. A read, so nothing to replay.
	ir.ExemptGated("POST /api/practices/{practiceId}/clients/list",
		"a read sent as a POST so a Client's name stays out of the URL (#1829): it writes nothing, so a repeat has nothing to replay",
		false, staffauth.AnyStaff, ListByNameHandler())
	// #2891: every Client the list's filters and order match, as a CSV.
	// Owner and Admin, the readers of the whole book leaving the product,
	// limited as a heavy endpoint (docs/api-design.md section 6).
	ir.ExemptGated("POST /api/practices/{practiceId}/clients/export",
		"a read whose one write is its audit row; a replay would store a book of Client names in the idempotency table",
		false, staffauth.OwnerAndAdmin, ExportHandler())
	ir.Replayable("POST /api/practices/{practiceId}/clients", false, CreateHandler())
	// #1715: the Add a Client forms the reader has not saved yet, their own
	// only. The contractor refusal is inside, as the create's is.
	g.Get("/api/practices/{practiceId}/client-drafts", staffauth.AnyStaff, DraftsHandler())
	ir.Exempt("PUT /api/practices/{practiceId}/client-drafts/{draftId}",
		"PUT replaces the whole draft under the id its form gave it; re-sending the same body is a no-op",
		false, SaveDraftHandler())
	ir.Exempt("DELETE /api/practices/{practiceId}/client-drafts/{draftId}",
		"deletes one draft; a retry finds it gone, which is what was asked",
		false, DiscardDraftHandler())
	g.Get("/api/practices/{practiceId}/clients/{clientId}", staffauth.AnyStaff, DetailHandler())
	ir.Exempt("PUT /api/practices/{practiceId}/clients/{clientId}",
		"PUT replaces the Client record wholesale; re-sending the same body is a no-op",
		false, EditHandler())
	// ADR-0017's amendment (#814): gate two's "This is her". Sets
	// merged_into on the absorbed row exactly once -- clients_update's
	// own USING clause (00171, standing = 'live') refuses a second
	// write to an already-tombstoned row, so a retry after the first
	// commit 409s instead of double-recording the absorb, the same shape
	// EraseHandler's own exemption below already argues.
	ir.Exempt("POST /api/practices/{practiceId}/clients/{clientId}/merge",
		"setMergedInto writes merged_into on the absorbed row exactly once; clients_update's USING clause (standing = 'live') refuses a second write to an already-tombstoned row, so a retry after the first commit 409s instead of absorbing it twice",
		false, MergeHandler())
	// #2754: one Client's Activity, thirty a page, newest first. AnyStaff
	// like the detail read; the contractor's reach is inside, as the
	// detail's is.
	g.Get("/api/practices/{practiceId}/clients/{clientId}/activity", staffauth.AnyStaff, ActivityHandler())
	// #3995: who read this Client's sealed values. Owner-only: it is evidence
	// about the Staff, not a line in the Client's Activity.
	g.Get("/api/practices/{practiceId}/clients/{clientId}/sealed-reads", staffauth.OwnerOnly, SealedReadsHandler())
	// #2754: Staff-only notes on the person. Read and write follow the
	// Client record's own reach (ADR-0017); the author's own change and the
	// author-or-Owner-or-Admin removal are inside the handlers.
	g.Get("/api/practices/{practiceId}/clients/{clientId}/notes", staffauth.AnyStaff, NotesListHandler())
	ir.Replayable("POST /api/practices/{practiceId}/clients/{clientId}/notes", false, NoteCreateHandler())
	ir.Replayable("PATCH /api/practices/{practiceId}/clients/{clientId}/notes/{noteId}", false, NoteChangeHandler())
	ir.Exempt("DELETE /api/practices/{practiceId}/clients/{clientId}/notes/{noteId}",
		"a second delete finds no note and 404s, so a retry after the first commit removes nothing twice and records nothing twice",
		false, NoteRemoveHandler())
	ir.Replayable("POST /api/practices/{practiceId}/clients/{clientId}/telehealth-consents", false, TelehealthConsentHandler())
	ir.Replayable("POST /api/practices/{practiceId}/clients/{clientId}/written-recommendations", false, WrittenRecommendationHandler())
	// #2754: what the merge above would do, read without doing it, by the
	// same plan. A read; the role gate is inside, as the merge's is.
	g.Get("/api/practices/{practiceId}/clients/{clientId}/merge-preview", staffauth.AnyStaff, MergePreviewHandler())
	// #691's precheck: the same unsettled-invoice fact the POST below
	// 409s on, read ahead of time so an Owner never reaches that 409 by
	// way of the confirmation screen. Owner-only, mirroring the POST's
	// own gate, per the payments/connect precedent.
	g.Get("/api/practices/{practiceId}/clients/{clientId}/erasure", staffauth.OwnerOnly, EraseEligibilityHandler())
	// #394's erasure, ADR-0027: the one act in the product that destroys
	// a fact, so Owner-only -- the same seat as the MFA switch and as the
	// eligibility read just above, declared here at the mount (#1016,
	// following #970 and #990) rather than checked inside the handler.
	// It is also the one route here whose repeat is a mistake worth
	// naming: it locks the row FOR UPDATE and 409s on an erased_at that
	// is already set, so a retry after the first commit refuses rather
	// than erasing twice.
	ir.ExemptGated("POST /api/practices/{practiceId}/clients/{clientId}/erasure",
		"erase() locks the clients row FOR UPDATE and refuses a row whose erased_at is already set; a retry after the first commit 409s instead of erasing twice",
		false, staffauth.OwnerOnly, EraseHandler())
	// #3479: what an Erasure held for a submitted Claim, and the Owner
	// finishing it once the payer's retention period ends. Owner-only like
	// the Erasure itself.
	g.Get("/api/practices/{practiceId}/clients/{clientId}/erasure-hold", staffauth.OwnerOnly, HoldHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/clients/{clientId}/erasure-hold/finish",
		"finishing locks the hold row FOR UPDATE and refuses one already finished; a retry after the first commit 409s instead of finishing twice",
		false, staffauth.OwnerOnly, FinishErasureHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/clients/{clientId}/erasure-hold/told",
		"recording it locks the hold row FOR UPDATE and refuses one already recorded; a retry after the first commit 409s instead of recording it twice",
		false, staffauth.OwnerOnly, ToldHandler())
}
