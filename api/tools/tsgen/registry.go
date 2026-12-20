package tsgen

import (
	"path/filepath"
	"reflect"

	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/billingneeds"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/claimmoney"
	"doula-cloud/api/internal/claimsagreement"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/mailsuppress"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/practicebilling"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/practicename"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/requestlink"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/website"
)

// ModulePath is the Go module the types live in.
const ModulePath = "doula-cloud/api/"

// OutputPath is where the generated module lives, from the api/ directory
// (root "."), or from a package directory two levels down in a test.
func OutputPath(root string) string {
	return filepath.Join(root, "..", "app", "src", "lib", "bff.generated.ts")
}

// Render is the generated module's source, read from the Go source under root.
func Render(root string) (string, error) {
	generator := Generator{ModulePath: ModulePath, Root: root}
	return generator.Generate(Responses()...)
}

// Responses are the types the app reads a response body as. A type is added
// here when a read in `app/src` moves from a hand-written interface to the
// generated one; everything such a type holds follows it into the output.
func Responses() []reflect.Type {
	return []reflect.Type{
		reflect.TypeFor[client.ListResponse](),
		reflect.TypeFor[portal.Detail](),
		reflect.TypeFor[payments.InvoiceView](),
		reflect.TypeFor[payments.ListInvoicesResponse](),
		reflect.TypeFor[payments.ContractorInvoicesResponse](),
		reflect.TypeFor[payments.PracticeInvoicesResponse](),
		reflect.TypeFor[payments.PaymentTermsResponse](),
		reflect.TypeFor[payments.BillingModeView](),
		reflect.TypeFor[payments.PaymentView](),
		reflect.TypeFor[payments.InvoiceTransitionView](),
		reflect.TypeFor[payments.MedicaidBlock](),
		reflect.TypeFor[contracts.ContractResponse](),
		reflect.TypeFor[contracts.ListResponse](),
		reflect.TypeFor[contracts.EarlierContract](),

		reflect.TypeFor[contracts.VoidRequestsAwaitingResponse](),
		reflect.TypeFor[client.EraseEligibility](),
		reflect.TypeFor[client.ErasureResponse](),
		reflect.TypeFor[client.Hold](),
		reflect.TypeFor[staffauth.ComingVersionsResponse](),

		reflect.TypeFor[practicetimezone.Response](),
		reflect.TypeFor[practicename.Response](),
		reflect.TypeFor[practicedeletion.StatusResponse](),
		reflect.TypeFor[practicedeletion.InitiateResponse](),
		reflect.TypeFor[website.Response](),
		reflect.TypeFor[requestlink.Response](),
		reflect.TypeFor[staffauth.MFAImpactResponse](),
		reflect.TypeFor[oncall.Settings](),
		reflect.TypeFor[oncall.SettingsResponse](),
		reflect.TypeFor[oncall.Effect](),
		reflect.TypeFor[oncall.EngagementOnCall](),
		reflect.TypeFor[oncall.Gap](),
		reflect.TypeFor[staffauth.Roster](),
		reflect.TypeFor[staffauth.WorkStateHistory](),
		reflect.TypeFor[staffauth.RotateSavedCodesResponse](),
		reflect.TypeFor[mailsuppress.ListResponse](),
		reflect.TypeFor[client.MergePreview](),
		reflect.TypeFor[client.CountResponse](),
		reflect.TypeFor[client.DoulaCountsResponse](),
		reflect.TypeFor[client.CreateResponse](),
		reflect.TypeFor[client.EditConflictResponse](),
		reflect.TypeFor[client.SearchResponse](),
		reflect.TypeFor[client.MergeResponse](),
		reflect.TypeFor[client.Record](),
		reflect.TypeFor[payments.RaisedInvoice](),
		reflect.TypeFor[payments.SavedBillingMode](),
		reflect.TypeFor[payments.ConnectStatusResponse](),
		reflect.TypeFor[payments.ConnectResponse](),
		reflect.TypeFor[billing.BalanceResponse](),
		reflect.TypeFor[billing.PurchaseResponse](),
		reflect.TypeFor[practicebilling.Details](),
		reflect.TypeFor[claimmoney.Response](),
		reflect.TypeFor[claimsagreement.Status](),
		reflect.TypeFor[payerenrollment.Overview](),
		reflect.TypeFor[billingneeds.Response](),
		reflect.TypeFor[superbill.ListResponse](),
		reflect.TypeFor[superbill.DraftView](),
		reflect.TypeFor[superbill.PreviewResponse](),
		reflect.TypeFor[claim.View](),
		reflect.TypeFor[claim.ListResponse](),
		reflect.TypeFor[claim.VisitsResponse](),
	}
}
