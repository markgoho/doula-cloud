package tsgen

import (
	"path/filepath"
	"reflect"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/staffauth"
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
	}
}
