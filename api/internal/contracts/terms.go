package contracts

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/staffauth"
)

// SoldBy is what makes a Contract's price: one amount, or hours at a rate.
type SoldBy string

// The two ways care is sold.
const (
	SoldByPrice SoldBy = "price"
	SoldByHour  SoldBy = "hour"
)

// ContractTerms is how the care on a Draft is sold (#4282). The BFF works
// the price of hours out. A rate or an amount left out is the one the Draft
// holds already, or the rate card's; only an Owner or an Admin sends one, or
// the Minutes included with a birth.
type ContractTerms struct {
	SoldBy               SoldBy `json:"soldBy"`
	AmountCents          *int64 `json:"amountCents,omitzero"`
	Minutes              *int64 `json:"minutes,omitzero"`
	OvernightMinutes     *int64 `json:"overnightMinutes,omitzero"`
	HourlyCents          *int64 `json:"hourlyCents,omitzero"`
	OvernightHourlyCents *int64 `json:"overnightHourlyCents,omitzero"`
}

// setsIncluded reports whether the terms change the hours included with a
// birth (#4284): Minutes with one price, and none for zero.
func (t ContractTerms) setsIncluded(kind engagementkind.Kind) bool {
	return kind == engagementkind.Birth && t.SoldBy == SoldByPrice && t.Minutes != nil
}

// PostContractRequest is the optional body of a POST Contract. Terms is
// required where the Practice sells this care by the hour.
type PostContractRequest struct {
	Terms *ContractTerms `json:"terms,omitzero"`
}

// PostpartumHours are the hours a Contract holds. Included is true for hours
// that come with a birth and have no rate. OvernightMinutes is absent where
// the Contract does not tell daytime from overnight. The rates are absent for
// a contractor (ADR-0008).
type PostpartumHours struct {
	Minutes              int64  `json:"minutes"`
	OvernightMinutes     *int64 `json:"overnightMinutes,omitzero"`
	HourlyCents          *int64 `json:"hourlyCents,omitzero"`
	OvernightHourlyCents *int64 `json:"overnightHourlyCents,omitzero"`
	Included             bool   `json:"included"`
}

func postpartumHoursOf(hours carehours.Hours) *PostpartumHours {
	if hours.Minutes == nil {
		return nil
	}
	return &PostpartumHours{
		Minutes:              *hours.Minutes,
		OvernightMinutes:     hours.OvernightMinutes,
		HourlyCents:          hours.HourlyCents,
		OvernightHourlyCents: hours.OvernightHourlyCents,
		Included:             !hours.ByTheHour(),
	}
}

// The refusals for a Draft's terms.
const (
	msgSelectSoldBy       = "Select how this care is sold"
	msgOnlyPostpartum     = "Only postpartum care is sold by the hour"
	msgNoHourlyRate       = "Your Practice has no hourly rate yet. Set one on the Rates page in Settings first."
	msgNoOvernightRate    = "Enter an overnight rate too"
	msgPriceIsNotYours    = "Only an Owner or an Admin can change the rate or the price of a Contract."
	msgIncludedIsNotYours = "Only an Owner or an Admin can change the hours included with a birth."
	msgPriceAmount        = "Enter a price in dollars and cents, such as 1200.00"
	msgHourlyHasNoAmount  = "This Contract is sold by the hour. Change its hours or its rate instead."
	msgDraftChanged       = "This Contract changed while you had it open. Check it and save again."
	fieldSoldBy           = "soldBy"
	fieldMinutes          = "minutes"
	fieldOvernightMinutes = "overnightMinutes"
	fieldHourlyCents      = "hourlyCents"
	fieldOvernightCents   = "overnightHourlyCents"
	fieldAmountCents      = "amountCents"
)

// rateCard is what the Practice charges for the Engagement's kind of care.
type rateCard struct {
	kind        engagementkind.Kind
	amountCents *int64
	hours       carehours.Card
}

// readRateCard reads the rate card for the caller's Engagement. The caller
// has taken carehours.HoldToPrice.
func readRateCard(ctx context.Context, c staffauth.Call) (rateCard, error) {
	var card rateCard
	if err := c.Tx.QueryRowContext(ctx,
		`SELECT e.kind::text, r.amount_cents
		 FROM engagements e
		 LEFT JOIN practice_rates r ON r.practice_id = e.practice_id AND r.kind = e.kind
		 WHERE e.id = $1`,
		c.EngagementID,
	).Scan(&card.kind, &card.amountCents); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- staffauth.Engagement already proved the Engagement exists
		return rateCard{}, fmt.Errorf("contracts: read rate card: %w", err)
	}
	hours, err := carehours.Read(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return rateCard{}, fmt.Errorf("contracts: read rate card: %w", err)
	}
	card.hours = hours
	return card, nil
}

// ContractSoldAs is which ways the Practice sells the care on an Engagement,
// with no rate and no price, so a contractor who may not read the rate card
// can still draft the Contract (#4389).
type ContractSoldAs struct {
	Price     bool `json:"price"`
	Hour      bool `json:"hour"`
	Overnight bool `json:"overnight"`
}

// GetContractSoldAsHandler reads the ContractSoldAs for :engagementId.
func GetContractSoldAsHandler() apierr.Endpoint[ContractSoldAs] {
	return staffauth.HandlerOf(func(w apierr.Reply[ContractSoldAs], r *http.Request, c staffauth.Call) {
		card, err := readRateCard(r.Context(), c)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, ContractSoldAs{
			Price:     card.amountCents != nil,
			Hour:      card.hours.HourlyCents != nil,
			Overnight: card.hours.OvernightHourlyCents != nil,
		})
	}, staffauth.EngagementReach("This Engagement can't be found"))
}

// priced is a Contract's price and what it is made from.
type priced struct {
	hours       carehours.Hours
	amountCents int64
	overridden  bool
	// includedOverridden is that the hours included with a birth were set for
	// this Client, so a change to the rate card leaves them.
	includedOverridden bool
}

func (ct contractRow) priced() priced {
	return priced{hours: ct.Hours, amountCents: ct.AmountCents, overridden: ct.AmountOverridden, includedOverridden: ct.IncludedOverridden}
}

func (p priced) equal(other priced) bool {
	return p.hours.Equal(other.hours) && p.amountCents == other.amountCents && p.overridden == other.overridden &&
		p.includedOverridden == other.includedOverridden
}

// termsRefusal is why the terms asked for cannot be held.
type termsRefusal struct {
	status int
	code   apierr.Code
	field  string
	msg    string
}

func (t *termsRefusal) write(w http.ResponseWriter) {
	if t.field == "" {
		apierr.Write(w, t.status, t.code, t.msg, nil)
		return
	}
	msg, details := apierr.FieldDetails(t.field, t.msg)
	apierr.Write(w, t.status, t.code, msg, details)
}

func badTerm(field, msg string) *termsRefusal {
	return &termsRefusal{http.StatusBadRequest, apierr.CodeInvalidArgument, field, msg}
}

func notSetYet(msg string) *termsRefusal {
	return &termsRefusal{http.StatusConflict, apierr.CodeFailedPrecondition, "", msg}
}

// price works out what a Draft holds from the terms asked for, the rate card
// and what the Draft holds now, nil for one being created. Only a reader who
// may price sets a rate or an amount, or drops one an Owner or an Admin set.
func (card rateCard) price(asked *ContractTerms, now *priced, mayPrice bool) (priced, *termsRefusal) {
	if asked == nil {
		if card.kind == engagementkind.Postpartum && card.hours.HourlyCents != nil {
			return priced{}, badTerm(fieldSoldBy, msgSelectSoldBy)
		}
		asked = &ContractTerms{SoldBy: SoldByPrice}
	}
	setsPrice := asked.AmountCents != nil || asked.HourlyCents != nil || asked.OvernightHourlyCents != nil
	dropsPrice := now != nil && now.overridden && now.hours.ByTheHour() != (asked.SoldBy == SoldByHour)
	if !mayPrice && (setsPrice || dropsPrice) {
		return priced{}, &termsRefusal{http.StatusForbidden, apierr.CodeForbidden, "", msgPriceIsNotYours}
	}
	if !mayPrice && asked.setsIncluded(card.kind) {
		return priced{}, &termsRefusal{http.StatusForbidden, apierr.CodeForbidden, "", msgIncludedIsNotYours}
	}
	switch asked.SoldBy {
	case SoldByPrice:
		return card.atOnePrice(asked, now)
	case SoldByHour:
		return card.byTheHour(asked, now)
	}
	return priced{}, badTerm(fieldSoldBy, msgSelectSoldBy)
}

func (card rateCard) atOnePrice(asked *ContractTerms, now *priced) (priced, *termsRefusal) {
	out := priced{}
	if now != nil && !now.hours.ByTheHour() {
		out = *now
	} else {
		if card.kind == engagementkind.Birth {
			out.hours.Minutes = card.hours.IncludedMinutes
		}
		if card.amountCents == nil && asked.AmountCents == nil {
			return priced{}, notSetYet(noRateSetMsg(string(card.kind)))
		}
		if card.amountCents != nil {
			out.amountCents = *card.amountCents
		}
	}
	if asked.setsIncluded(card.kind) && !carehours.Same(asked.Minutes, out.hours.Minutes) {
		if *asked.Minutes != 0 && !carehours.ValidMinutes(*asked.Minutes) {
			return priced{}, badTerm(fieldMinutes, carehours.MsgHours)
		}
		out.hours.Minutes = asked.Minutes
		if *asked.Minutes == 0 {
			out.hours.Minutes = nil
		}
		out.includedOverridden = !carehours.Same(out.hours.Minutes, card.hours.IncludedMinutes)
	}
	if asked.AmountCents == nil || *asked.AmountCents == out.amountCents {
		return out, nil
	}
	if *asked.AmountCents <= 0 {
		return priced{}, badTerm(fieldAmountCents, msgPriceAmount)
	}
	out.amountCents = *asked.AmountCents
	out.overridden = !carehours.Same(asked.AmountCents, card.amountCents)
	return out, nil
}

func (card rateCard) byTheHour(asked *ContractTerms, now *priced) (priced, *termsRefusal) {
	held := now != nil && now.hours.ByTheHour()
	if card.kind != engagementkind.Postpartum && !held {
		return priced{}, badTerm(fieldSoldBy, msgOnlyPostpartum)
	}
	cardRates := carehours.Hours{HourlyCents: card.hours.HourlyCents, OvernightHourlyCents: card.hours.OvernightHourlyCents}
	out := priced{hours: cardRates}
	if held {
		out = *now
	}
	if asked.HourlyCents != nil {
		typed := carehours.Hours{HourlyCents: asked.HourlyCents, OvernightHourlyCents: asked.OvernightHourlyCents}
		if !typed.SameRates(out.hours) {
			out.overridden = !typed.SameRates(cardRates)
		}
		out.hours = typed
	}
	if refusal := refusedRates(asked, out.hours); refusal != nil {
		return priced{}, refusal
	}
	hours, refusal := askedMinutes(asked, out.hours)
	if refusal != nil {
		return priced{}, refusal
	}
	out.hours = hours
	out.amountCents = hours.Price()
	return out, nil
}

func refusedRates(asked *ContractTerms, rates carehours.Hours) *termsRefusal {
	switch {
	case asked.HourlyCents == nil && asked.OvernightHourlyCents != nil:
		return badTerm(fieldHourlyCents, carehours.MsgRate)
	case rates.HourlyCents == nil:
		return notSetYet(msgNoHourlyRate)
	case !carehours.ValidRate(*rates.HourlyCents):
		return badTerm(fieldHourlyCents, carehours.MsgRate)
	case rates.OvernightHourlyCents != nil && !carehours.ValidRate(*rates.OvernightHourlyCents):
		return badTerm(fieldOvernightCents, carehours.MsgRate)
	}
	return nil
}

// askedMinutes puts the hours asked for beside rates. At two rates either
// number may be left out or zero, but not both.
func askedMinutes(asked *ContractTerms, rates carehours.Hours) (carehours.Hours, *termsRefusal) {
	daytime, overnight := minutesOrNone(asked.Minutes), minutesOrNone(asked.OvernightMinutes)
	rates.Minutes, rates.OvernightMinutes = &daytime, nil
	if rates.OvernightHourlyCents == nil {
		if overnight != 0 {
			return carehours.Hours{}, badTerm(fieldOvernightCents, msgNoOvernightRate)
		}
		if !carehours.ValidMinutes(daytime) {
			return carehours.Hours{}, badTerm(fieldMinutes, carehours.MsgHours)
		}
		return rates, nil
	}
	rates.OvernightMinutes = &overnight
	if overnight != 0 && !carehours.ValidMinutes(overnight) {
		return carehours.Hours{}, badTerm(fieldOvernightMinutes, carehours.MsgHours)
	}
	if (daytime != 0 || overnight == 0) && !carehours.ValidMinutes(daytime) {
		return carehours.Hours{}, badTerm(fieldMinutes, carehours.MsgHours)
	}
	return rates, nil
}

func minutesOrNone(minutes *int64) int64 {
	if minutes == nil {
		return 0
	}
	return *minutes
}

// recordTermsChanged records what moved on a Draft: its price and rates, kept
// from a contractor, and its hours, which are not.
func recordTermsChanged(ctx context.Context, c staffauth.Call, contractID string, before, after priced) error {
	about := activity.About(activity.DiffKeyContractID, contractID)
	if before.amountCents != after.amountCents || !before.hours.SameRates(after.hours) {
		if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionContractAmountOverridden,
			activity.AmountDiff{AmountCentsBefore: before.amountCents, AmountCentsAfter: after.amountCents, HourlyRates: activity.HourlyRatesOf(before.hours, after.hours)}, about); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("contracts: record price: %w", err)
		}
	}
	if !before.hours.SameMinutes(after.hours) {
		if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionContractHoursChanged,
			activity.HoursDiffOf(before.hours, after.hours), about); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("contracts: record hours: %w", err)
		}
	}
	return nil
}

// requireDraftAtRates is requireLockedContract for a write that may price the
// Contract from the rate card, held first.
func requireDraftAtRates(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID string) (contractRow, bool) {
	if _, err := tx.ExecContext(r.Context(),
		`SELECT 1 FROM practices WHERE id = (SELECT practice_id FROM engagements WHERE id = $1) FOR SHARE`, engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return contractRow{}, false
	}
	return requireLockedContract(w, r, tx, engagementID)
}
