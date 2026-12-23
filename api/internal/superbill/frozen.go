package superbill

import (
	"context"
	"database/sql"
	"errors"
)

// ErrNotIssued is LoadFrozen's answer for a Superbill that is a draft, is
// voided, or does not exist: only an issued one has a document.
var ErrNotIssued = errors.New("superbill: not issued")

// ErrErased is LoadFrozen's answer for an issued Superbill whose Client was
// erased: the frozen name is gone and the document no longer renders.
var ErrErased = errors.New("superbill: client erased")

// Client is the Client's details as the Superbill carries them: read live
// into a draft's preview, frozen on issue.
type Client struct {
	GivenName         string  `json:"givenName"`
	FamilyName        *string `json:"familyName,omitempty"`
	DateOfBirth       *string `json:"dateOfBirth,omitempty"`
	AddressLine1      *string `json:"addressLine1,omitempty"`
	AddressLine2      *string `json:"addressLine2,omitempty"`
	AddressLocality   *string `json:"addressLocality,omitempty"`
	AddressRegion     *string `json:"addressRegion,omitempty"`
	AddressPostalCode *string `json:"addressPostalCode,omitempty"`
}

// Provider is the Practice's billing details as the Superbill carries them.
type Provider struct {
	BillingName       *string `json:"billingName,omitempty"`
	AddressLine1      *string `json:"addressLine1,omitempty"`
	AddressLine2      *string `json:"addressLine2,omitempty"`
	AddressLocality   *string `json:"addressLocality,omitempty"`
	AddressRegion     *string `json:"addressRegion,omitempty"`
	AddressPostalCode *string `json:"addressPostalCode,omitempty"`
	Phone             *string `json:"phone,omitempty"`
	EIN               *string `json:"ein,omitempty"`
	NPI               *string `json:"npi,omitempty"`
}

// FrozenLine is one line of an issued Superbill, as the PDF prints it.
type FrozenLine struct {
	ServiceDate        string
	ServiceType        ServiceType
	ProcedureCode      string
	Modifier           *string
	Units              int
	PlaceOfService     string
	DiagnosisCode      string
	ChargeCents        int64
	StaffName          *string
	StaffNPI           *string
	StaffCertification *string
	// VisitMinutes is the recorded length of the line's Visit, and
	// VisitOvernight whether it was overnight, nil where the Contract does not
	// tell the two apart. Both are nil on a Superbill that does not print hours.
	VisitMinutes   *int64
	VisitOvernight *bool
}

// Frozen is everything an issued Superbill's PDF prints, read from the
// columns issue froze and nothing live.
type Frozen struct {
	SuperbillID     string
	EngagementID    string
	Reference       string
	IssuedOn        string
	AmountPaidCents int64
	Client          Client
	Provider        Provider
	Lines           []FrozenLine
	// Payments is empty on a Superbill issued before #3980, which froze only
	// the total.
	Payments []FrozenPayment
	// ContractPrice is nil on a Superbill that does not print it.
	ContractPrice *ContractPrice
	// Rates holds no rate on a Superbill that does not print one.
	Rates hourlyRates
	// BirthDate is nil on a Superbill that does not print it.
	BirthDate *string
}

// TotalCents is the charges on every line.
func (f Frozen) TotalCents() int64 {
	var total int64
	for _, l := range f.Lines {
		total += l.ChargeCents
	}
	return total
}

func readClient(ctx context.Context, tx *sql.Tx, engagementID string) (Client, error) {
	var c Client
	err := tx.QueryRowContext(ctx,
		`SELECT c.given_name, c.family_name, c.date_of_birth::text, c.address_line1, c.address_line2,
		        c.address_locality, c.address_region, c.address_postal_code
		   FROM engagements e JOIN clients c ON c.id = e.client_id WHERE e.id = $1`, engagementID,
	).Scan(&c.GivenName, &c.FamilyName, &c.DateOfBirth, &c.AddressLine1, &c.AddressLine2,
		&c.AddressLocality, &c.AddressRegion, &c.AddressPostalCode)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return c, wrap(err)
}

func readProvider(ctx context.Context, tx *sql.Tx, practiceID string) (Provider, error) {
	var p Provider
	err := tx.QueryRowContext(ctx,
		`SELECT billing_name, billing_address_line1, billing_address_line2, billing_address_locality,
		        billing_address_region, billing_address_postal_code, billing_phone, billing_ein, billing_npi
		   FROM practices WHERE id = $1`, practiceID,
	).Scan(&p.BillingName, &p.AddressLine1, &p.AddressLine2, &p.AddressLocality,
		&p.AddressRegion, &p.AddressPostalCode, &p.Phone, &p.EIN, &p.NPI)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return p, wrap(err)
}

// LoadFrozen reads an issued Superbill's frozen columns on tx, whichever
// tier it is: Staff by Practice, a Client by her own Engagement, so the
// portal and Staff render the same bytes. A Superbill that is not issued
// answers ErrNotIssued, and one whose Client was erased ErrErased.
func LoadFrozen(ctx context.Context, tx *sql.Tx, superbillID string) (Frozen, error) {
	var f Frozen
	var status string
	var client Client
	var given, issuedOn *string
	var ref *string
	var paid, price *int64
	err := tx.QueryRowContext(ctx,
		`SELECT id, engagement_id, status::text, reference, issued_on::text, amount_paid_cents,
		        client_given_name, client_family_name, client_date_of_birth::text, client_address_line1,
		        client_address_line2, client_address_locality, client_address_region, client_address_postal_code,
		        provider_billing_name, provider_address_line1, provider_address_line2, provider_address_locality,
		        provider_address_region, provider_address_postal_code, provider_phone, provider_ein, provider_npi,
		        contract_price_cents, contract_hourly_cents, contract_overnight_hourly_cents, birth_date::text
		   FROM superbills WHERE id = $1`, superbillID,
	).Scan(&f.SuperbillID, &f.EngagementID, &status, &ref, &issuedOn, &paid,
		&given, &client.FamilyName, &client.DateOfBirth, &client.AddressLine1,
		&client.AddressLine2, &client.AddressLocality, &client.AddressRegion, &client.AddressPostalCode,
		&f.Provider.BillingName, &f.Provider.AddressLine1, &f.Provider.AddressLine2, &f.Provider.AddressLocality,
		&f.Provider.AddressRegion, &f.Provider.AddressPostalCode, &f.Provider.Phone, &f.Provider.EIN, &f.Provider.NPI,
		&price, &f.Rates.HourlyCents, &f.Rates.OvernightHourlyCents, &f.BirthDate)
	if errors.Is(err, sql.ErrNoRows) {
		return f, ErrNotIssued
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, wrap(err)
	}
	if status != string(StatusIssued) {
		return f, ErrNotIssued
	}
	if given == nil {
		return f, ErrErased
	}
	client.GivenName = *given
	f.Client = client
	f.Reference, f.IssuedOn, f.AmountPaidCents = *ref, *issuedOn, *paid
	if price != nil {
		f.ContractPrice = newContractPrice(*price, *paid)
	}
	if f.Payments, err = readFrozenPayments(ctx, tx, superbillID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, err
	}
	rows, err := tx.QueryContext(ctx,
		`SELECT service_date::text, service_type::text, procedure_code, modifier, units, place_of_service,
		        diagnosis_code, charge_cents, staff_name, staff_npi, staff_certification, visit_minutes, visit_overnight
		   FROM superbill_lines WHERE superbill_id = $1 ORDER BY position`, superbillID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return f, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var l FrozenLine
		if err := rows.Scan(&l.ServiceDate, &l.ServiceType, &l.ProcedureCode, &l.Modifier, &l.Units, &l.PlaceOfService,
			&l.DiagnosisCode, &l.ChargeCents, &l.StaffName, &l.StaffNPI, &l.StaffCertification,
			&l.VisitMinutes, &l.VisitOvernight); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return f, wrap(err)
		}
		f.Lines = append(f.Lines, l)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return f, wrap(rows.Err())
}
