package contracts

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"regexp"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/engagementkind"
)

const (
	cardHourly    = 4500
	cardOvernight = 5500
	cardPrice     = 180000
)

const plainProse = "Terms."

func soldAllWays() rateCard {
	return rateCard{
		kind:        engagementkind.Postpartum,
		amountCents: new(int64(cardPrice)),
		hours:       carehours.Card{IncludedMinutes: new(int64(720)), HourlyCents: new(int64(cardHourly)), OvernightHourlyCents: new(int64(cardOvernight))},
	}
}

func birthCard() rateCard {
	card := soldAllWays()
	card.kind = engagementkind.Birth
	return card
}

func soldOneHourlyRate() rateCard {
	card := soldAllWays()
	card.hours.OvernightHourlyCents = nil
	return card
}

func hourly(minutes, rate int64) carehours.Hours {
	return carehours.Hours{Minutes: &minutes, HourlyCents: &rate}
}

func split(minutes, rate, overnight, overnightRate int64) carehours.Hours {
	return carehours.Hours{Minutes: &minutes, HourlyCents: &rate, OvernightMinutes: &overnight, OvernightHourlyCents: &overnightRate}
}

func agreedAs(hours carehours.Hours, amountCents int64, overridden bool) *priced {
	return &priced{hours: hours, amountCents: amountCents, overridden: overridden}
}

func TestRateCardPrice(t *testing.T) {
	for _, tc := range []struct {
		name  string
		card  rateCard
		asked *ContractTerms
		now   *priced
		want  *priced
	}{
		{"a birth takes its price and its included hours", birthCard(), nil, nil, agreedAs(carehours.Hours{Minutes: new(int64(720))}, cardPrice, false)},
		{
			"postpartum sold at one price only", rateCard{kind: engagementkind.Postpartum, amountCents: new(int64(cardPrice))}, nil, nil,
			agreedAs(carehours.Hours{}, cardPrice, false),
		},
		{
			"postpartum at one price", soldAllWays(), &ContractTerms{SoldBy: SoldByPrice}, nil,
			agreedAs(carehours.Hours{}, cardPrice, false),
		},
		{
			"a price of its own", soldAllWays(), &ContractTerms{SoldBy: SoldByPrice, AmountCents: new(int64(150000))}, nil,
			agreedAs(carehours.Hours{}, 150000, true),
		},
		{
			"back to the rate card's price", soldAllWays(), &ContractTerms{SoldBy: SoldByPrice, AmountCents: new(int64(cardPrice))},
			agreedAs(carehours.Hours{}, 150000, true), agreedAs(carehours.Hours{}, cardPrice, false),
		},
		{
			"the price it holds stays", soldAllWays(), &ContractTerms{SoldBy: SoldByPrice},
			agreedAs(carehours.Hours{}, 150000, true), agreedAs(carehours.Hours{}, 150000, true),
		},
		{
			"both hourly rates", soldAllWays(), &ContractTerms{SoldBy: SoldByHour, Minutes: new(int64(1440)), OvernightMinutes: new(int64(480))}, nil,
			agreedAs(split(1440, cardHourly, 480, cardOvernight), 24*cardHourly+8*cardOvernight, false),
		},
		{
			"overnight hours only", soldAllWays(), &ContractTerms{SoldBy: SoldByHour, OvernightMinutes: new(int64(480))}, nil,
			agreedAs(split(0, cardHourly, 480, cardOvernight), 8*cardOvernight, false),
		},
		{
			"one hourly rate", soldOneHourlyRate(), &ContractTerms{SoldBy: SoldByHour, Minutes: new(int64(570))}, nil,
			agreedAs(hourly(570, cardHourly), 42750, false),
		},
		{
			"a rate of its own", soldOneHourlyRate(), &ContractTerms{SoldBy: SoldByHour, Minutes: new(int64(600)), HourlyCents: new(int64(4000))}, nil,
			agreedAs(hourly(600, 4000), 40000, true),
		},
		{
			"more hours keep the rate it holds", soldOneHourlyRate(), &ContractTerms{SoldBy: SoldByHour, Minutes: new(int64(660))},
			agreedAs(hourly(600, 4000), 40000, true), agreedAs(hourly(660, 4000), 44000, true),
		},
		{
			"back to the rate card's rate", soldOneHourlyRate(), &ContractTerms{SoldBy: SoldByHour, Minutes: new(int64(600)), HourlyCents: new(int64(cardHourly))},
			agreedAs(hourly(600, 4000), 40000, true), agreedAs(hourly(600, cardHourly), 45000, false),
		},
		{
			"from hours to one price", soldAllWays(), &ContractTerms{SoldBy: SoldByPrice},
			agreedAs(hourly(600, 4000), 40000, true), agreedAs(carehours.Hours{}, cardPrice, false),
		},
		{
			"from hours to a price the rate card does not have", rateCard{kind: engagementkind.Postpartum}, &ContractTerms{SoldBy: SoldByPrice, AmountCents: new(int64(90000))},
			agreedAs(hourly(600, 4000), 40000, false), agreedAs(carehours.Hours{}, 90000, true),
		},
		{
			"hours on work that became a birth", birthCard(), &ContractTerms{SoldBy: SoldByHour, Minutes: new(int64(660))},
			agreedAs(hourly(600, 4000), 40000, false), agreedAs(hourly(660, 4000), 44000, false),
		},
	} {
		got, refusal := tc.card.price(tc.asked, tc.now, true)
		if refusal != nil || !got.equal(*tc.want) {
			t.Errorf("%s: price = %+v, %+v, want %+v", tc.name, got, refusal, *tc.want)
		}
	}
}

func TestRateCardPrice_Refusals(t *testing.T) {
	unpriced := rateCard{kind: engagementkind.Postpartum}
	byHour := func(terms ContractTerms) *ContractTerms {
		terms.SoldBy = SoldByHour
		return &terms
	}
	for _, tc := range []struct {
		name   string
		card   rateCard
		asked  *ContractTerms
		status int
		field  string
		msg    string
	}{
		{"not asked how it is sold", soldAllWays(), nil, http.StatusBadRequest, fieldSoldBy, msgSelectSoldBy},
		{"a way that is not one", soldAllWays(), &ContractTerms{SoldBy: "visit"}, http.StatusBadRequest, fieldSoldBy, msgSelectSoldBy},
		{"a birth by the hour", birthCard(), byHour(ContractTerms{Minutes: new(int64(60))}), http.StatusBadRequest, fieldSoldBy, msgOnlyPostpartum},
		{"no price to take", unpriced, nil, http.StatusConflict, "", noRateSetMsg("postpartum")},
		{"no hourly rate to take", unpriced, byHour(ContractTerms{Minutes: new(int64(60))}), http.StatusConflict, "", msgNoHourlyRate},
		{"a price of nothing", soldAllWays(), &ContractTerms{SoldBy: SoldByPrice, AmountCents: new(int64(0))}, http.StatusBadRequest, fieldAmountCents, msgPriceAmount},
		{"no hours", soldOneHourlyRate(), byHour(ContractTerms{}), http.StatusBadRequest, fieldMinutes, carehours.MsgHours},
		{"no hours at either rate", soldAllWays(), byHour(ContractTerms{}), http.StatusBadRequest, fieldMinutes, carehours.MsgHours},
		{"hours that are not a quarter", soldAllWays(), byHour(ContractTerms{Minutes: new(int64(61))}), http.StatusBadRequest, fieldMinutes, carehours.MsgHours},
		{"overnight hours below zero", soldAllWays(), byHour(ContractTerms{Minutes: new(int64(60)), OvernightMinutes: new(int64(-60))}), http.StatusBadRequest, fieldOvernightMinutes, carehours.MsgHours},
		{"overnight hours and no overnight rate", soldOneHourlyRate(), byHour(ContractTerms{Minutes: new(int64(60)), OvernightMinutes: new(int64(60))}), http.StatusBadRequest, fieldOvernightCents, msgNoOvernightRate},
		{"a rate too low", soldAllWays(), byHour(ContractTerms{Minutes: new(int64(60)), HourlyCents: new(int64(1))}), http.StatusBadRequest, fieldHourlyCents, carehours.MsgRate},
		{"an overnight rate too low", soldAllWays(), byHour(ContractTerms{Minutes: new(int64(60)), HourlyCents: new(int64(4500)), OvernightHourlyCents: new(int64(1))}), http.StatusBadRequest, fieldOvernightCents, carehours.MsgRate},
		{"an overnight rate alone", soldAllWays(), byHour(ContractTerms{Minutes: new(int64(60)), OvernightHourlyCents: new(int64(6000))}), http.StatusBadRequest, fieldHourlyCents, carehours.MsgRate},
	} {
		_, got := tc.card.price(tc.asked, nil, true)
		if got == nil || got.status != tc.status || got.field != tc.field || got.msg != tc.msg {
			t.Errorf("%s: refusal = %+v, want %d on %q: %s", tc.name, got, tc.status, tc.field, tc.msg)
		}
	}
}

func TestRateCardPrice_ADoulaSetsHoursAndNoRateOrPrice(t *testing.T) {
	overridden := agreedAs(carehours.Hours{}, 150000, true)
	for _, tc := range []struct {
		name    string
		asked   ContractTerms
		now     *priced
		refused bool
	}{
		{"hours", ContractTerms{SoldBy: SoldByHour, Minutes: new(int64(60))}, nil, false},
		{"one price", ContractTerms{SoldBy: SoldByPrice}, nil, false},
		{"an amount", ContractTerms{SoldBy: SoldByPrice, AmountCents: new(int64(1))}, nil, true},
		{"a rate", ContractTerms{SoldBy: SoldByHour, Minutes: new(int64(60)), HourlyCents: new(int64(1))}, nil, true},
		{"an overnight rate", ContractTerms{SoldBy: SoldByHour, Minutes: new(int64(60)), OvernightHourlyCents: new(int64(1))}, nil, true},
		{"hours in place of a price an Owner set", ContractTerms{SoldBy: SoldByHour, Minutes: new(int64(60))}, overridden, true},
		{"the price an Owner set, as it is", ContractTerms{SoldBy: SoldByPrice}, overridden, false},
	} {
		_, got := soldAllWays().price(&tc.asked, tc.now, false)
		if (got != nil && got.status == http.StatusForbidden) != tc.refused || !tc.refused && got != nil {
			t.Errorf("%s: refusal = %+v, want refused %t", tc.name, got, tc.refused)
		}
	}
}

func TestTermLines(t *testing.T) {
	for _, tc := range []struct {
		name string
		ct   contractRow
		want []string
	}{
		{"no hours", contractRow{Prose: plainProse}, nil},
		{"included with a birth", contractRow{Prose: plainProse, Hours: carehours.Hours{Minutes: new(int64(720))}}, []string{"Postpartum hours included: 12 hours"}},
		{
			"by the hour, the price not in the text", contractRow{Prose: plainProse, Hours: hourly(1200, cardHourly), AmountCents: 90000},
			[]string{"Postpartum hours: 20 hours at $45.00 an hour", "Price: $900.00"},
		},
		{
			"by the hour, the price in the text", contractRow{Prose: "Price: {{price}}", Hours: split(1440, cardHourly, 480, cardOvernight), AmountCents: 152000},
			[]string{"Postpartum hours, daytime: 24 hours at $45.00 an hour", "Postpartum hours, overnight: 8 hours at $55.00 an hour"},
		},
	} {
		if got := termLines(tc.ct); !slices.Equal(got, tc.want) {
			t.Errorf("%s: termLines = %q, want %q", tc.name, got, tc.want)
		}
	}
}

// The digest is of the file #4591 lays out for this input, less the instant
// fpdf stamps on every file: a change to it changes how every new signed
// Contract is printed.
func TestRenderContractPDF_WithoutHoursIsTheSameFile(t *testing.T) {
	pdf, err := renderContractPDF("Care for Jamie.\n\nPrice: $2,400.00", nil, nil, signature{
		version: 1, fullLegalName: "Jamie Rivera", signedAt: time.Date(2026, time.October, 27, 18, 5, 0, 0, time.UTC), consent: signConsentLine,
	})
	if err != nil {
		t.Fatalf("render: %v", err)
	}
	const want = "9adf9364544e8b6f9d8218a8882e5db94dba4a70e9e79ba7bd9ecffb31f51b0f"
	undated := regexp.MustCompile(`/(CreationDate|ModDate) \(D:\d+[^)]*\)`).ReplaceAll(pdf, nil)
	if sum := sha256.Sum256(undated); hex.EncodeToString(sum[:]) != want {
		t.Errorf("digest = %x, want %s", sum, want)
	}
}
