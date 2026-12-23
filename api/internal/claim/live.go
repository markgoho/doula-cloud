package claim

import "doula-cloud/api/internal/payerrates"

// price gives a line the region the payer's own rule puts a ZIP in, with the
// rate in force there on the date of service and the amount expected for its
// units, or none of them where the file has no answer.
func (l *Line) price(payer payerrates.Payer, zip string) {
	l.RegionPlace, l.RateCents, l.ExpectedCents, l.RateEffectiveFrom = nil, nil, nil, nil
	l.Region = payer.RegionFor(zip)
	if zip != "" {
		l.RegionPlace = &zip
	}
	service, _ := payer.Service(string(l.ServiceID))
	if rate, ok := service.RateOn(l.Region, l.ServiceDate); ok {
		expected := rate.Cents * l.Units
		l.RateCents, l.ExpectedCents, l.RateEffectiveFrom = &rate.Cents, &expected, &rate.EffectiveFrom
	}
}
