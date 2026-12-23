package claim

import "doula-cloud/api/internal/payerrates"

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
