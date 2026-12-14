package superbill

import (
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

const engagementBase = "/api/practices/{practiceId}/engagements/{engagementId}/superbills"

// Mount registers the Superbill endpoints, all Owner and Admin only.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get(engagementBase, staffauth.OwnerAndAdmin, ListHandler())
	g.Get(engagementBase+"/{superbillId}", staffauth.OwnerAndAdmin, GetHandler())
	ir.ExemptGated("POST "+engagementBase,
		"starting a draft only drafts the Visits not already on a Superbill, so a repeat finds none of them again and the partial unique index keeps a Visit on one Superbill",
		true, staffauth.OwnerAndAdmin, PostDraftHandler())
	ir.ExemptGated("PUT "+engagementBase+"/{superbillId}/lines",
		"full replacement of a draft's lines; re-sending the same body leaves the same lines",
		true, staffauth.OwnerAndAdmin, PutLinesHandler())
	g.Get(engagementBase+"/{superbillId}/check", staffauth.OwnerAndAdmin, PreviewHandler())
	g.Get(engagementBase+"/{superbillId}/pdf", staffauth.OwnerAndAdmin, PDFHandler())
	ir.ReplayableGated("POST "+engagementBase+"/{superbillId}/issue", true, staffauth.OwnerAndAdmin, IssueHandler())
	ir.ReplayableGated("POST "+engagementBase+"/{superbillId}/void", true, staffauth.OwnerAndAdmin, VoidHandler())
	ir.ExemptGated("DELETE "+engagementBase+"/{superbillId}",
		"deleting a draft that is already gone refuses with a 404 and changes nothing",
		true, staffauth.OwnerAndAdmin, DeleteHandler())
}
